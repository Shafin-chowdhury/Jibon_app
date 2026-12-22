import csv
import io
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

DB_PATH = Path(__file__).resolve().parent / "screenings.db"
router = APIRouter(prefix="/api/screenings", tags=["screenings"])


class ScreeningUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[float] = None
    gender: Optional[str] = None
    hb: Optional[float] = None
    rbc: Optional[float] = None
    mcv: Optional[float] = None
    mch: Optional[float] = None
    rdw: Optional[float] = None
    thalassemia_result: Optional[str] = None
    iron_def_result: Optional[str] = None


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _detect_ts_column(conn: sqlite3.Connection) -> str:
    cols = {row[1] for row in conn.execute("PRAGMA table_info(records)").fetchall()}
    if "timestamp" in cols:
        return "timestamp"
    if "created_at" in cols:
        return "created_at"
    return "rowid"


def _row_to_record(row: sqlite3.Row, ts_col: str) -> Dict[str, Any]:
    keys = set(row.keys())
    ts_val = row[ts_col] if ts_col in keys else ""
    name_val = row["name"] if "name" in keys and row["name"] else "Anonymous"
    return {
        "id": row["id"],
        "patient_name": name_val,
        "age": row["age"] if "age" in keys else None,
        "gender": row["gender"] if "gender" in keys else None,
        "values": {
            "Hb": row["hb"] if "hb" in keys else None,
            "RBC": row["rbc"] if "rbc" in keys else None,
            "MCV": row["mcv"] if "mcv" in keys else None,
            "MCH": row["mch"] if "mch" in keys else None,
            "RDW": row["rdw"] if "rdw" in keys else None,
        },
        "mentzer": row["mentzer"] if "mentzer" in keys else None,
        "green_king": row["green_king"] if "green_king" in keys else None,
        "shine_lal": row["shine_lal"] if "shine_lal" in keys else None,
        "thalassemia_result": row["thalassemia_result"] if "thalassemia_result" in keys else None,
        "iron_def_result": row["iron_def_result"] if "iron_def_result" in keys else None,
        "input_method": row["input_method"] if "input_method" in keys else "manual",
        "created_at": ts_val or "",
    }


@router.get("")
def list_screenings(limit: int = Query(default=200, ge=1, le=1000)) -> List[Dict[str, Any]]:
    with get_db() as conn:
        ts_col = _detect_ts_column(conn)
        rows = conn.execute(
            f"SELECT * FROM records ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [_row_to_record(r, ts_col) for r in rows]


@router.get("/stats")
def screening_stats() -> Dict[str, Any]:
    with get_db() as conn:
        ts_col = _detect_ts_column(conn)
        total = conn.execute("SELECT COUNT(*) FROM records").fetchone()[0]

        if ts_col in ("timestamp", "created_at"):
            today = conn.execute(
                f"""
                SELECT COUNT(*) FROM records
                WHERE date(substr(TRIM({ts_col}), 1, 10)) = date('now', 'localtime')
                """
            ).fetchone()[0]
        else:
            today = total

        metrics = conn.execute(
            """
            SELECT
                AVG(hb) AS avg_hb, MAX(hb) AS max_hb,
                AVG(rdw) AS avg_rdw, MAX(rdw) AS max_rdw
            FROM records
            """
        ).fetchone()

        by_method_rows = conn.execute(
            """
            SELECT COALESCE(NULLIF(TRIM(input_method), ''), 'unknown') AS method, COUNT(*) AS cnt
            FROM records
            GROUP BY method
            """
        ).fetchall()

    return {
        "total": total,
        "today": today,
        "avg_hb": round(metrics["avg_hb"], 2) if metrics["avg_hb"] is not None else None,
        "max_hb": round(metrics["max_hb"], 2) if metrics["max_hb"] is not None else None,
        "avg_rdw": round(metrics["avg_rdw"], 2) if metrics["avg_rdw"] is not None else None,
        "max_rdw": round(metrics["max_rdw"], 2) if metrics["max_rdw"] is not None else None,
        "by_method": {r["method"]: r["cnt"] for r in by_method_rows},
    }


@router.get("/export.csv")
def export_screenings_csv(q: Optional[str] = Query(default=None)):
    sql = "SELECT * FROM records"
    params: List[Any] = []
    if q and q.strip():
        sql += " WHERE COALESCE(name, '') LIKE ? OR COALESCE(thalassemia_result, '') LIKE ?"
        like = f"%{q.strip()}%"
        params.extend([like, like])
    sql += " ORDER BY id DESC"

    with get_db() as conn:
        rows = conn.execute(sql, params).fetchall()

    buf = io.StringIO()
    writer = csv.writer(buf)
    if rows:
        writer.writerow(rows[0].keys())
        for r in rows:
            writer.writerow([r[k] for k in r.keys()])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="jibon_screenings.csv"'},
    )


@router.patch("/{record_id}")
def update_screening(record_id: int, payload: ScreeningUpdate) -> Dict[str, Any]:
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update.")

    set_clause = ", ".join(f"{col} = ?" for col in updates)
    params = list(updates.values()) + [record_id]

    with get_db() as conn:
        ts_col = _detect_ts_column(conn)
        cur = conn.execute(f"UPDATE records SET {set_clause} WHERE id = ?", params)
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Record not found.")
        row = conn.execute("SELECT * FROM records WHERE id = ?", (record_id,)).fetchone()

    return _row_to_record(row, ts_col)


@router.delete("/{record_id}")
def delete_screening(record_id: int) -> Dict[str, Any]:
    with get_db() as conn:
        cur = conn.execute("DELETE FROM records WHERE id = ?", (record_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Record not found.")
    return {"deleted": True, "id": record_id}