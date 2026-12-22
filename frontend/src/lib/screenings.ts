export interface CbcValues {
  Hb: number | null;
  RBC: number | null;
  MCV: number | null;
  MCH: number | null;
  RDW: number | null;
}

export interface ScreeningRecord {
  id: number;
  patient_name: string;
  age: number | null;
  gender: string | null;
  values: CbcValues;
  prediction: string | null;
  rejected: Record<string, string>;
  created_at: string;
}

export interface SaveScreeningInput {
  patient_name?: string | null;
  age?: number | null;
  gender?: string | null;
  Hb: number | null;
  RBC: number | null;
  MCV: number | null;
  MCH: number | null;
  RDW: number | null;
  prediction?: string | null;
  rejected?: Record<string, string>;
}

export async function saveScreening(input: SaveScreeningInput): Promise<ScreeningRecord> {
  const payload = {
    patient_name: input.patient_name?.trim() ? input.patient_name.trim() : null,
    age: typeof input.age === "number" && Number.isFinite(input.age) ? input.age : null,
    gender: input.gender || null,
    Hb: input.Hb,
    RBC: input.RBC,
    MCV: input.MCV,
    MCH: input.MCH,
    RDW: input.RDW,
    prediction: input.prediction ?? null,
    rejected: input.rejected ?? {},
  };

  const res = await fetch("/api/screenings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || `Failed to save screening (HTTP ${res.status}).`);
  }
  return data as ScreeningRecord;
}

export async function fetchScreenings(limit = 50): Promise<ScreeningRecord[]> {
  const res = await fetch(`/api/screenings?limit=${limit}`, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || `Failed to load screenings (HTTP ${res.status}).`);
  }
  return data as ScreeningRecord[];
}