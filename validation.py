import math
import re
from typing import Any, Optional

NUMERIC_RE = re.compile(r"^\d+(?:\.\d+)?$")

CBC_LIMITS = {
    "age": {"label": "Age", "unit": "years", "min": 1.0, "max": 100.0},
    "hb":  {"label": "Hemoglobin", "unit": "g/dL", "min": 3.0, "max": 20.0},
    "rbc": {"label": "RBC Count", "unit": "10¹²/L", "min": 2.0, "max": 8.5},
    "mcv": {"label": "MCV", "unit": "fL", "min": 40.0, "max": 130.0},
    "mch": {"label": "MCH", "unit": "pg", "min": 10.0, "max": 45.0},
    "rdw": {"label": "RDW", "unit": "%", "min": 8.0, "max": 35.0},
}

# Maps OCR keys ("Hb", "RBC", etc.) to validation keys ("hb", "rbc", etc.)
OCR_TO_KEY = {"Hb": "hb", "RBC": "rbc", "MCV": "mcv", "MCH": "mch", "RDW": "rdw"}


def validate_numeric_field(key: str, raw: Any) -> tuple[Optional[float], Optional[str]]:
    meta = CBC_LIMITS[key]
    label, unit, lo, hi = meta["label"], meta["unit"], meta["min"], meta["max"]

    if raw is None or isinstance(raw, bool):
        return None, f"Please enter a valid {label} value."

    s = str(raw).strip()
    if not s:
        return None, f"Please enter a valid {label} value."

    if not NUMERIC_RE.match(s):
        return (
            None,
            f"Please enter a valid numeric {label} value (digits only, no letters or negative signs).",
        )

    val = float(s)
    if not math.isfinite(val) or val <= 0:
        return None, f"Please enter a valid positive {label} value."

    if val < lo or val > hi:
        return (
            None,
            f"{label} is outside the accepted input range ({lo:g}–{hi:g} {unit}).",
        )

    return val, None


def validate_cbc_payload(payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    cleaned: dict[str, Any] = {}
    errors: dict[str, str] = {}

    name = str(payload.get("name") or "").strip()
    cleaned["name"] = name[:100]

    gender = str(payload.get("gender") or "").strip()
    if gender not in ("Male", "Female"):
        errors["gender"] = "Please select a valid Gender (Male or Female)."
    else:
        cleaned["gender"] = gender

    for key in ("age", "hb", "rbc", "mcv", "mch", "rdw"):
        val, err = validate_numeric_field(key, payload.get(key))
        if err:
            errors[key] = err
        else:
            cleaned[key] = val

    cleaned["input_method"] = str(payload.get("input_method") or "Manual").strip() or "Manual"
    return cleaned, errors