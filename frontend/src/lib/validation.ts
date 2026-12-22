export type NumericFieldKey = "age" | "hb" | "rbc" | "mcv" | "mch" | "rdw";

export type FieldRule = {
  label: string;
  unit: string;
  min: number;
  max: number;
  placeholder: string;
};

export const CBC_LIMITS: Record<NumericFieldKey, FieldRule> = {
  age: { label: "Age", unit: "years", min: 1, max: 100, placeholder: "e.g. 47" },
  hb:  { label: "Hemoglobin", unit: "g/dL", min: 3, max: 20, placeholder: "14.1" },
  rbc: { label: "RBC Count", unit: "10¹²/L", min: 2, max: 8.5, placeholder: "5.15" },
  mcv: { label: "MCV", unit: "fL", min: 40, max: 130, placeholder: "65.5" },
  mch: { label: "MCH", unit: "pg", min: 10, max: 45, placeholder: "20.3" },
  rdw: { label: "RDW", unit: "%", min: 8, max: 35, placeholder: "15.0" },
};

const NUMERIC_RE = /^\d+(?:\.\d+)?$/;
const PARTIAL_NUMERIC_RE = /^\d*(?:\.\d*)?$/;

export function isAllowedPartialDecimal(value: string): boolean {
  return PARTIAL_NUMERIC_RE.test(value);
}

export function validateNumericField(key: NumericFieldKey, raw: string): string | null {
  const { label, unit, min, max } = CBC_LIMITS[key];
  const s = raw.trim();

  if (!s) {
    return `Please enter a valid ${label} value.`;
  }

  if (!NUMERIC_RE.test(s)) {
    return `Please enter a valid numeric ${label} value (digits only, no letters or negative signs).`;
  }

  const val = Number(s);
  if (!Number.isFinite(val) || val <= 0) {
    return `Please enter a valid positive ${label} value.`;
  }

  if (val < min || val > max) {
    return `${label} is outside the accepted input range (${min}–${max} ${unit}).`;
  }

  return null;
}

export function validateAllNumeric(
  values: Record<NumericFieldKey, string>
): Partial<Record<NumericFieldKey, string>> {
  const errors: Partial<Record<NumericFieldKey, string>> = {};
  (Object.keys(CBC_LIMITS) as NumericFieldKey[]).forEach((key) => {
    const err = validateNumericField(key, values[key]);
    if (err) errors[key] = err;
  });
  return errors;
}