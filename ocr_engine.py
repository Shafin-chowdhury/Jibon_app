import io
import re
from typing import Dict, List, Optional, Tuple, Union

from fastapi import UploadFile
from PIL import Image, ImageOps

try:
    import easyocr  # type: ignore
    import numpy as np  # type: ignore
except Exception:  # pragma: no cover
    easyocr = None
    np = None

_READER = None


def _get_reader():
    global _READER
    if _READER is None and easyocr is not None:
        _READER = easyocr.Reader(["en"], gpu=False)
    return _READER


CBC_RANGES: Dict[str, Tuple[float, float]] = {
    "Hb": (3.0, 20.0),
    "RBC": (2.0, 8.5),
    "MCV": (40.0, 130.0),
    "MCH": (10.0, 45.0),
    "RDW": (8.0, 35.0),  # Mapped from RDW-CV
}

_NUMBER_RE = re.compile(r"(?<!\w)(\d+(?:\.\d+)?)(?!\w)")


def _normalize_label_text(text: str) -> str:
    s = re.sub(r"\s+", " ", text.strip())
    # Normalize Hemoglobin aliases (HB, Hb, HBG, HGB, and occasional OCR 'OB HBG' noise)
    s = re.sub(r"\b(?:OB\s+)?H[BG]B?\b", "HGB", s, flags=re.IGNORECASE)
    # Normalize RDW-CV variants first so RDW-SD never steals RDW
    s = re.sub(r"\bRDW[\s_\-]*CV\b", "RDW-CV", s, flags=re.IGNORECASE)
    s = re.sub(r"\bRDW[\s_\-]*SD\b", "RDW-SD", s, flags=re.IGNORECASE)
    return s


def _extract_row_number(line: str, low: float, high: float) -> Tuple[Optional[float], Optional[str]]:
    sanitized = re.sub(r"\d+(?:\.\d+)?\s*[-–—~]\s*\d+(?:\.\d+)?", " ", line)
    matches = _NUMBER_RE.findall(sanitized)
    fallback_bad: Optional[str] = None

    for raw in matches:
        val = float(raw)
        if low <= val <= high:
            return round(val, 2), None
        if raw.isdigit() and len(raw) == 3:
            scaled = val / 10.0
            if low <= scaled <= high:
                return round(scaled, 2), None
        if fallback_bad is None and val > 0:
            fallback_bad = raw

    return None, fallback_bad


def extract_cbc_from_lines(
    lines: List[str],
) -> Tuple[Dict[str, Optional[float]], Dict[str, str]]:
    values: Dict[str, Optional[float]] = {k: None for k in CBC_RANGES}
    rejected: Dict[str, str] = {}
    bad_reads: Dict[str, str] = {}

    normalized_lines = [_normalize_label_text(l) for l in lines if l and l.strip()]

    for line in normalized_lines:
        upper = line.upper()

        if values["Hb"] is None and re.search(r"\bHGB\b", upper):
            val, bad = _extract_row_number(line, *CBC_RANGES["Hb"])
            if val is not None:
                values["Hb"] = val
            elif bad:
                bad_reads["Hb"] = bad

        if values["RBC"] is None and re.search(r"\bRBC\b", upper):
            val, bad = _extract_row_number(line, *CBC_RANGES["RBC"])
            if val is not None:
                values["RBC"] = val
            elif bad:
                bad_reads["RBC"] = bad

        if values["MCV"] is None and re.search(r"\bMCV\b", upper):
            val, bad = _extract_row_number(line, *CBC_RANGES["MCV"])
            if val is not None:
                values["MCV"] = val
            elif bad:
                bad_reads["MCV"] = bad

        if values["MCH"] is None and re.search(r"\bMCH\b", upper) and "MCHC" not in upper:
            val, bad = _extract_row_number(line, *CBC_RANGES["MCH"])
            if val is not None:
                values["MCH"] = val
            elif bad:
                bad_reads["MCH"] = bad

        if values["RDW"] is None and re.search(r"\bRDW-CV\b", upper):
            val, bad = _extract_row_number(line, *CBC_RANGES["RDW"])
            if val is not None:
                values["RDW"] = val
            elif bad:
                bad_reads["RDW"] = bad

    if values["Hb"] is None:
        for line in normalized_lines:
            upper = line.upper()
            if re.search(r"\b(?:HB|HEMOGLOBIN|HAEMOGLOBIN)\b", upper):
                val, bad = _extract_row_number(line, *CBC_RANGES["Hb"])
                if val is not None:
                    values["Hb"] = val
                    bad_reads.pop("Hb", None)
                    break
                if bad and "Hb" not in bad_reads:
                    bad_reads["Hb"] = bad

    for field, (low, high) in CBC_RANGES.items():
        if values[field] is None:
            if field in bad_reads:
                rejected[field] = (
                    f"OCR read '{bad_reads[field]}', which is outside the accepted input "
                    f"range ({low:g}–{high:g}). Please enter it manually."
                )
            else:
                rejected[field] = (
                    f"Could not read {field} clearly from report. Please enter it manually."
                )

    return values, rejected


def _prepare_image(image_bytes: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(image_bytes))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception as exc:
        raise ValueError("Could not decode image file.") from exc

    max_side = max(img.size)
    if max_side > 1800:
        scale = 1800 / max_side
        img = img.resize(
            (max(1, int(img.width * scale)), max(1, int(img.height * scale))),
            Image.Resampling.LANCZOS,
        )
    return img


def _run_easyocr_lines(image_bytes: bytes) -> List[str]:
    img = _prepare_image(image_bytes)
    reader = _get_reader()
    if reader is None or np is None:
        raise RuntimeError("OCR engine unavailable on server.")

    detections: List[Tuple[float, float, str]] = []
    results = reader.readtext(np.array(img))
    for item in results:
        if len(item) < 2:
            continue
        box, text = item[0], str(item[1]).strip()
        if not text:
            continue
        ys = [pt[1] for pt in box]
        xs = [pt[0] for pt in box]
        detections.append((sum(ys) / len(ys), min(xs), text))

    detections.sort(key=lambda d: (d[0], d[1]))
    lines: List[str] = []
    current_y: Optional[float] = None
    current_tokens: List[str] = []

    for y, _, text in detections:
        if current_y is None or abs(y - current_y) <= 18:
            current_tokens.append(text)
            current_y = y if current_y is None else (current_y + y) / 2
        else:
            lines.append(" ".join(current_tokens))
            current_tokens = [text]
            current_y = y

    if current_tokens:
        lines.append(" ".join(current_tokens))

    return lines


def extract_cbc_values(
    source: Union[io.BytesIO, bytes, bytearray, List[str]],
) -> Tuple[Dict[str, Optional[float]], Dict[str, str], List[str]]:
    """Entry point expected by app.py (accepts BytesIO/bytes or pre-extracted lines)."""
    if isinstance(source, list):
        vals, rejected = extract_cbc_from_lines(source)
        return vals, rejected, source

    if isinstance(source, io.BytesIO):
        raw_bytes = source.getvalue()
    elif isinstance(source, (bytes, bytearray)):
        raw_bytes = bytes(source)
    else:
        raise ValueError("Unsupported OCR input.")

    lines = _run_easyocr_lines(raw_bytes)
    vals, rejected = extract_cbc_from_lines(lines)
    return vals, rejected, lines


async def run_ocr_on_upload(
    file: UploadFile,
) -> Tuple[Dict[str, Optional[float]], Dict[str, str], List[str]]:
    raw_bytes = await file.read()
    return extract_cbc_values(raw_bytes)