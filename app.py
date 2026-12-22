import io
import re
import socket
import sqlite3
import time
from datetime import datetime
from typing import Any

import joblib
import pandas as pd
from fastapi import Body, FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ocr_engine import extract_cbc_values
from validation import CBC_LIMITS, validate_cbc_payload
from db_screenings import router as screenings_router

app = FastAPI(title="JIBON Screening API")
app.include_router(screenings_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

model_data = joblib.load("live_model.pkl")
pipeline = model_data["pipeline"] if isinstance(model_data, dict) else model_data

# Verify against `le.classes_` in Filter_dataset.ipynb
LABEL_MAP = {
    0: "Normal",
    1: "Beta Thalassemia Trait (Beta Minor)",
    2: "HbE Trait",
}


def init_db():
    conn = sqlite3.connect("screenings.db")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT, name TEXT, age REAL, gender TEXT,
            hb REAL, rbc REAL, mcv REAL, mch REAL, rdw REAL,
            mentzer REAL, green_king REAL, shine_lal REAL,
            thalassemia_result TEXT, iron_def_result TEXT, input_method TEXT
        )
        """
    )
    conn.commit()
    conn.close()


init_db()

UPLOAD_SESSIONS: dict[str, dict] = {}
SESSION_TTL_SECONDS = 1800
SESSION_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{6,64}$")
MAX_IMAGE_BYTES = 15 * 1024 * 1024


def cleanup_sessions():
    now = time.time()
    expired = [k for k, v in UPLOAD_SESSIONS.items() if now - v["created_at"] > SESSION_TTL_SECONDS]
    for k in expired:
        UPLOAD_SESSIONS.pop(k, None)


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


async def run_ocr_on_upload(file: UploadFile):
    filename = (file.filename or "").lower()
    allowed_ext = filename.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp"))
    is_image_mime = (file.content_type or "").startswith("image/")
    if not (is_image_mime or allowed_ext):
        raise HTTPException(status_code=400, detail="Please upload an image file (JPG, PNG, or WEBP).")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image is too large (max 15 MB).")

    try:
        vals, rejected, raw_text = await run_in_threadpool(extract_cbc_values, io.BytesIO(content))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return vals, rejected, raw_text


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/limits")
def get_limits():
    return CBC_LIMITS


@app.get("/api/network-info")
def network_info():
    return {"lan_ip": get_lan_ip()}


@app.post("/api/ocr")
async def ocr_scan(file: UploadFile = File(...)):
    vals, rejected, raw_text = await run_ocr_on_upload(file)
    return {"values": vals, "rejected": rejected, "raw_text": raw_text}


@app.post("/api/phone-upload/{session_id}")
async def phone_upload(session_id: str, file: UploadFile = File(...)):
    cleanup_sessions()
    if not SESSION_ID_RE.match(session_id):
        raise HTTPException(status_code=400, detail="Invalid upload session ID.")

    vals, rejected, raw_text = await run_ocr_on_upload(file)
    UPLOAD_SESSIONS[session_id] = {
        "status": "done",
        "values": vals,
        "rejected": rejected,
        "raw_text": raw_text,
        "created_at": time.time(),
    }
    return {"status": "done", "values": vals, "rejected": rejected, "raw_text": raw_text}


@app.get("/api/phone-upload/{session_id}")
def get_phone_upload(session_id: str):
    cleanup_sessions()
    data = UPLOAD_SESSIONS.get(session_id)
    if not data:
        return {"status": "waiting"}
    return {
        "status": "done",
        "values": data["values"],
        "rejected": data["rejected"],
        "raw_text": data["raw_text"],
    }


@app.delete("/api/phone-upload/{session_id}")
def clear_phone_upload(session_id: str):
    UPLOAD_SESSIONS.pop(session_id, None)
    return {"status": "cleared"}


@app.post("/api/predict")
def predict(payload: dict[str, Any] = Body(...)):
    data, field_errors = validate_cbc_payload(payload)
    if field_errors:
        has_missing = any(
            str(payload.get(k) or "").strip() == "" for k in ("age", "hb", "rbc", "mcv", "mch", "rdw")
        )
        summary = (
            "All required CBC parameters must be completed."
            if has_missing
            else "One or more CBC parameters are outside the accepted input range."
        )
        return JSONResponse(status_code=422, content={"detail": summary, "field_errors": field_errors})

    mentzer = round(data["mcv"] / data["rbc"], 1)
    green_king = round((data["mcv"] * data["mcv"] * data["rdw"]) / (data["hb"] * 100), 1)
    shine_lal = round((data["mcv"] * data["mcv"] * data["mch"]) / 100, 1)
    gender_n = 0.0 if data["gender"] == "Male" else 1.0

    # Exact 10-feature order expected by live_model.pkl
    input_df = pd.DataFrame([{
        "Gender_N": gender_n,
        "Age_N": data["age"],
        "Hb": data["hb"],
        "MCV": data["mcv"],
        "MCH": data["mch"],
        "RDW": data["rdw"],
        "RBC": data["rbc"],
        "Mentzer index": mentzer,
        "Green King Index": green_king,
        "Shine and Lal Index": shine_lal,
    }])

    pred_code = int(pipeline.predict(input_df)[0])
    thal_result = LABEL_MAP.get(pred_code, f"Class {pred_code}")
    iron_result = (
        "Iron Deficiency Detected"
        if (mentzer > 13 and data["rdw"] > 14.5)
        else "No Iron Deficiency Detected"
    )

    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn = sqlite3.connect("screenings.db")
    cur = conn.execute(
        "INSERT INTO records VALUES (NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            ts, data["name"], data["age"], data["gender"],
            data["hb"], data["rbc"], data["mcv"], data["mch"], data["rdw"],
            mentzer, green_king, shine_lal,
            thal_result, iron_result, data["input_method"],
        ),
    )
    record_id = cur.lastrowid
    conn.commit()
    conn.close()

    return {
        "record_id": record_id,
        "timestamp": ts,
        "thalassemia_result": thal_result,
        "iron_def_result": iron_result,
        "indices": {
            "mentzer": mentzer,
            "green_king": green_king,
            "shine_lal": shine_lal,
        },
    }