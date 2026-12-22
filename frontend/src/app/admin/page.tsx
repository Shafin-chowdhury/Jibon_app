"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

interface ScreeningRecord {
  id: number;
  patient_name: string;
  age: number | null;
  gender: string | null;
  values: {
    Hb: number | null;
    RBC: number | null;
    MCV: number | null;
    MCH: number | null;
    RDW: number | null;
  };
  mentzer: number | null;
  green_king: number | null;
  shine_lal: number | null;
  thalassemia_result: string | null;
  iron_def_result: string | null;
  input_method: string | null;
  created_at: string;
}

interface ScreeningStats {
  total: number;
  today: number;
  avg_hb: number | null;
  max_hb: number | null;
  avg_rdw: number | null;
  max_rdw: number | null;
  by_method: Record<string, number>;
}

interface RocPoint {
  fpr: number;
  tpr: number;
}

interface RocSeries {
  label: string;
  auc: number;
  color: string;
  points: RocPoint[];
}

interface EvaluationMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  labels: string[];
  confusionMatrix: number[][];
  rocCurves: RocSeries[];
}

const DEFAULT_EVALUATION: EvaluationMetrics = {
  accuracy: 0.942,
  precision: 0.935,
  recall: 0.928,
  f1: 0.931,
  labels: ["Normal", "Beta Thal Trait", "HbE Trait"],
  confusionMatrix: [
    [142, 4, 2],
    [5, 88, 3],
    [3, 4, 61],
  ],
  rocCurves: [
    {
      label: "Normal",
      auc: 0.978,
      color: "#0d9488",
      points: [
        { fpr: 0, tpr: 0 },
        { fpr: 0.02, tpr: 0.72 },
        { fpr: 0.05, tpr: 0.91 },
        { fpr: 0.12, tpr: 0.96 },
        { fpr: 0.25, tpr: 0.99 },
        { fpr: 1, tpr: 1 },
      ],
    },
    {
      label: "Beta Thal Trait",
      auc: 0.964,
      color: "#0284c7",
      points: [
        { fpr: 0, tpr: 0 },
        { fpr: 0.03, tpr: 0.65 },
        { fpr: 0.08, tpr: 0.87 },
        { fpr: 0.16, tpr: 0.94 },
        { fpr: 0.32, tpr: 0.98 },
        { fpr: 1, tpr: 1 },
      ],
    },
    {
      label: "HbE Trait",
      auc: 0.952,
      color: "#f59e0b",
      points: [
        { fpr: 0, tpr: 0 },
        { fpr: 0.04, tpr: 0.58 },
        { fpr: 0.1, tpr: 0.83 },
        { fpr: 0.2, tpr: 0.92 },
        { fpr: 0.38, tpr: 0.97 },
        { fpr: 1, tpr: 1 },
      ],
    },
  ],
};

function computeFallbackStats(records: ScreeningRecord[]): ScreeningStats {
  const hbs = records
    .map((r) => r.values.Hb)
    .filter((v): v is number => typeof v === "number" && !Number.isNaN(v));
  const rdws = records
    .map((r) => r.values.RDW)
    .filter((v): v is number => typeof v === "number" && !Number.isNaN(v));

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todayCount = records.filter((r) =>
    (r.created_at || "").startsWith(todayPrefix)
  ).length;

  const byMethod: Record<string, number> = {};
  for (const r of records) {
    const key = (r.input_method || "manual").trim() || "manual";
    byMethod[key] = (byMethod[key] || 0) + 1;
  }

  return {
    total: records.length,
    today: todayCount,
    avg_hb: hbs.length
      ? Number((hbs.reduce((a, b) => a + b, 0) / hbs.length).toFixed(2))
      : null,
    max_hb: hbs.length ? Number(Math.max(...hbs).toFixed(2)) : null,
    avg_rdw: rdws.length
      ? Number((rdws.reduce((a, b) => a + b, 0) / rdws.length).toFixed(2))
      : null,
    max_rdw: rdws.length ? Number(Math.max(...rdws).toFixed(2)) : null,
    by_method: byMethod,
  };
}

function resultBadgeClass(val: string | null) {
  const s = (val || "").toLowerCase();
  if (s.includes("beta") || s.includes("thal")) {
    return "bg-sky-50 text-sky-900 ring-1 ring-sky-300/80 shadow-[0_0_12px_rgba(56,189,248,0.2)]";
  }
  if (s.includes("hbe") || s.includes("trait")) {
    return "bg-amber-50 text-amber-900 ring-1 ring-amber-300/80 shadow-[0_0_12px_rgba(251,191,36,0.2)]";
  }
  if (s.includes("normal")) {
    return "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300/80 shadow-[0_0_12px_rgba(16,185,129,0.2)]";
  }
  return "bg-teal-50 text-teal-900 ring-1 ring-teal-300/70";
}

function RocCurveSvg({ series }: { series: RocSeries[] }) {
  const size = 280;
  const pad = 38;
  const plot = size - pad * 2;
  const toX = (fpr: number) => pad + fpr * plot;
  const toY = (tpr: number) => pad + (1 - tpr) * plot;

  return (
    <div className="flex flex-col gap-3">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="mx-auto w-full max-w-[330px] overflow-visible"
        role="img"
        aria-label="ROC-AUC Curve"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line
              x1={pad}
              y1={toY(t)}
              x2={size - pad}
              y2={toY(t)}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray={t === 0 || t === 1 ? undefined : "3 3"}
            />
            <line
              x1={toX(t)}
              y1={pad}
              x2={toX(t)}
              y2={size - pad}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray={t === 0 || t === 1 ? undefined : "3 3"}
            />
            <text
              x={pad - 6}
              y={toY(t) + 3}
              textAnchor="end"
              className="fill-slate-400 text-[9px] font-medium tabular-nums"
            >
              {t.toFixed(2)}
            </text>
            <text
              x={toX(t)}
              y={size - pad + 14}
              textAnchor="middle"
              className="fill-slate-400 text-[9px] font-medium tabular-nums"
            >
              {t.toFixed(2)}
            </text>
          </g>
        ))}

        <line
          x1={toX(0)}
          y1={toY(0)}
          x2={toX(1)}
          y2={toY(1)}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />

        {series.map((s) => {
          const d = s.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(p.fpr)} ${toY(p.tpr)}`)
            .join(" ");
          return (
            <path
              key={s.label}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        <text
          x={pad + plot / 2}
          y={size - 6}
          textAnchor="middle"
          className="fill-slate-600 text-[10px] font-semibold"
        >
          False Positive Rate (1 - Specificity)
        </text>
        <text
          x={11}
          y={pad + plot / 2}
          textAnchor="middle"
          transform={`rotate(-90 11 ${pad + plot / 2})`}
          className="fill-slate-600 text-[10px] font-semibold"
        >
          True Positive Rate (Sensitivity)
        </text>
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {series.map((s) => (
          <span
            key={s.label}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            {s.label} · AUC{" "}
            <strong className="tabular-nums text-slate-950">{s.auc.toFixed(3)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const [records, setRecords] = useState<ScreeningRecord[]>([]);
  const [stats, setStats] = useState<ScreeningStats | null>(null);
  const [statsNote, setStatsNote] = useState("");
  const [evaluation, setEvaluation] = useState<EvaluationMetrics>(DEFAULT_EVALUATION);
  const [isFallbackEval, setIsFallbackEval] = useState(true);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<ScreeningRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError("");
    setStatsNote("");
    try {
      const [recRes, statRes, evalRes] = await Promise.all([
        fetch(`${API_BASE}/api/screenings?limit=200`, { cache: "no-store" }),
        fetch(`${API_BASE}/api/screenings/stats`, { cache: "no-store" }),
        fetch(`${API_BASE}/api/evaluate`, { cache: "no-store" }).catch(() => null),
      ]);
      if (!recRes.ok) throw new Error(`Failed to load records (HTTP ${recRes.status})`);
      const recData: ScreeningRecord[] = await recRes.json();
      setRecords(recData);

      if (statRes.ok) {
        const statData: ScreeningStats = await statRes.json();
        setStats(statData);
      } else {
        setStats(computeFallbackStats(recData));
        setStatsNote(`Stats endpoint returned HTTP ${statRes.status}; showing local fallback.`);
      }

      if (evalRes && evalRes.ok) {
        const evalData = (await evalRes.json()) as Partial<EvaluationMetrics>;
        if (
          Array.isArray(evalData.confusionMatrix) &&
          Array.isArray(evalData.rocCurves) &&
          Array.isArray(evalData.labels)
        ) {
          setEvaluation({
            accuracy: evalData.accuracy ?? DEFAULT_EVALUATION.accuracy,
            precision: evalData.precision ?? DEFAULT_EVALUATION.precision,
            recall: evalData.recall ?? DEFAULT_EVALUATION.recall,
            f1: evalData.f1 ?? DEFAULT_EVALUATION.f1,
            labels: evalData.labels,
            confusionMatrix: evalData.confusionMatrix,
            rocCurves: evalData.rocCurves,
          });
          setIsFallbackEval(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        (r.patient_name || "").toLowerCase().includes(q) ||
        (r.thalassemia_result || "").toLowerCase().includes(q) ||
        (r.iron_def_result || "").toLowerCase().includes(q) ||
        (r.input_method || "").toLowerCase().includes(q) ||
        String(r.id).includes(q)
    );
  }, [records, query]);

  const maxMatrixVal = useMemo(
    () =>
      Math.max(
        1,
        ...evaluation.confusionMatrix.flatMap((row) => row.map((cell) => cell))
      ),
    [evaluation.confusionMatrix]
  );

  const macroAuc = useMemo(() => {
    if (!evaluation.rocCurves.length) return 0;
    return (
      evaluation.rocCurves.reduce((sum, s) => sum + s.auc, 0) /
      evaluation.rocCurves.length
    );
  }, [evaluation.rocCurves]);

  const handleDelete = async (id: number) => {
    if (!window.confirm(`Delete screening record #${id}?`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/screenings/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`Delete failed (HTTP ${res.status})`);
      setRecords((prev) => prev.filter((r) => r.id !== id));
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete record.");
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/screenings/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editing.patient_name === "Anonymous" ? null : editing.patient_name,
          age: editing.age,
          gender: editing.gender,
          hb: editing.values.Hb,
          rbc: editing.values.RBC,
          mcv: editing.values.MCV,
          mch: editing.values.MCH,
          rdw: editing.values.RDW,
          thalassemia_result: editing.thalassemia_result,
          iron_def_result: editing.iron_def_result,
        }),
      });
      if (!res.ok) throw new Error(`Update failed (HTTP ${res.status})`);
      setEditing(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setSaving(false);
    }
  };

  const exportUrl = `${API_BASE}/api/screenings/export.csv${
    query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""
  }`;

  const displayStats = stats ?? computeFallbackStats(records);
  const methodEntries = Object.entries(displayStats.by_method || {});

  return (
    <div className="relative min-h-screen bg-white text-slate-950">
      <style jsx global>{`
        @keyframes admin-drift-a {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(-3deg); }
          50% { transform: translate3d(10px, -14px, 0) rotate(4deg); }
        }
        @keyframes admin-drift-b {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(4deg); }
          50% { transform: translate3d(-10px, -10px, 0) rotate(-3deg); }
        }
        @keyframes admin-glow {
          0%, 100% { opacity: 0.45; transform: scale(0.97); }
          50% { opacity: 0.78; transform: scale(1.06); }
        }
        .admin-png-a { animation: admin-drift-a 8s ease-in-out infinite; will-change: transform; }
        .admin-png-b { animation: admin-drift-b 9.5s ease-in-out infinite 1.2s; will-change: transform; }
        .admin-halo { animation: admin-glow 4.5s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .admin-png-a, .admin-png-b, .admin-halo { animation: none; }
        }
      `}</style>

      <div className="admin-halo pointer-events-none fixed -top-28 -left-24 z-0 h-96 w-96 rounded-full bg-teal-300/25 blur-3xl" />
      <div className="admin-halo pointer-events-none fixed top-20 right-0 z-0 h-96 w-96 rounded-full bg-sky-300/25 blur-3xl" />

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/blood-cells-1.png"
        alt=""
        aria-hidden="true"
        className="admin-png-a pointer-events-none fixed top-28 right-6 z-0 h-32 w-32 rounded-full object-contain opacity-20 mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/blood-drop-2.png"
        alt=""
        aria-hidden="true"
        className="admin-png-b pointer-events-none fixed bottom-8 left-6 z-0 h-28 w-28 rounded-full object-contain opacity-20 mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />

      <header className="sticky top-0 z-20 border-b border-teal-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-500 text-white shadow-[0_0_24px_rgba(20,184,166,0.4)]">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-10h8V3h-8v8z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
                  JIBON Admin Console
                </h1>
                <span className="hidden rounded-full border border-teal-300 bg-teal-50 px-3 py-0.5 text-xs font-extrabold text-teal-800 shadow-[0_0_14px_rgba(45,212,191,0.3)] sm:inline-flex">
                  Live DB
                </span>
              </div>
              <p className="text-sm font-medium text-slate-600">
                CBC Screening History, Edits &amp; Model Evaluation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border-2 border-cyan-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow-[0_0_16px_rgba(56,189,248,0.18)] transition hover:border-teal-400 hover:bg-teal-50/50"
            >
              <svg className="h-4 w-4 text-teal-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Screening
            </Link>
            <a
              href={exportUrl}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_0_22px_rgba(20,184,166,0.38)] transition hover:brightness-105"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Export CSV
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl space-y-6 px-6 py-7">
        {statsNote && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
            {statsNote}
          </div>
        )}

        {/* KPI Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative overflow-hidden rounded-2xl border-2 border-teal-100 bg-white/95 p-5 shadow-[0_0_28px_rgba(20,184,166,0.12)]">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-teal-500 to-cyan-500" />
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Total Screenings
            </p>
            <p className="mt-2 text-4xl font-black tabular-nums tracking-tight text-slate-950">
              {displayStats.total}
            </p>
          </div>

          <div className="relative overflow-hidden rounded-2xl border-2 border-cyan-100 bg-white/95 p-5 shadow-[0_0_28px_rgba(56,189,248,0.14)]">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-cyan-500 to-sky-500" />
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Screenings Today
            </p>
            <p className="mt-2 text-4xl font-black tabular-nums tracking-tight text-teal-700">
              {displayStats.today}
            </p>
          </div>

          <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-100 bg-white/95 p-5 shadow-[0_0_28px_rgba(16,185,129,0.12)]">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-emerald-500 to-teal-500" />
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Hb (Mean / Max)
            </p>
            <p className="mt-2 text-3xl font-black tabular-nums tracking-tight text-slate-950">
              {displayStats.avg_hb ?? "—"}{" "}
              <span className="text-lg font-semibold text-slate-400">/</span>{" "}
              {displayStats.max_hb ?? "—"}
            </p>
          </div>

          <div className="relative overflow-hidden rounded-2xl border-2 border-sky-100 bg-white/95 p-5 shadow-[0_0_28px_rgba(59,130,246,0.12)]">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-sky-500 to-indigo-500" />
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              RDW-CV (Mean / Max)
            </p>
            <p className="mt-2 text-3xl font-black tabular-nums tracking-tight text-slate-950">
              {displayStats.avg_rdw ?? "—"}{" "}
              <span className="text-lg font-semibold text-slate-400">/</span>{" "}
              {displayStats.max_rdw ?? "—"}
            </p>
          </div>
        </section>

        {/* Confusion Matrix + ROC-AUC Curve Together */}
        <section className="space-y-3 rounded-2xl border-2 border-teal-100 bg-white/95 p-5 shadow-[0_0_32px_rgba(20,184,166,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-slate-950">
                Model Evaluation · Confusion Matrix &amp; ROC–AUC
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Acc {(evaluation.accuracy * 100).toFixed(1)}% · Prec{" "}
                {(evaluation.precision * 100).toFixed(1)}% · Rec{" "}
                {(evaluation.recall * 100).toFixed(1)}% · F1{" "}
                {(evaluation.f1 * 100).toFixed(1)}%
              </p>
            </div>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">
              {isFallbackEval ? "Sample Metrics" : "Live /api/evaluate"} · Macro AUC{" "}
              {macroAuc.toFixed(3)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Confusion Matrix (Actual vs. Predicted)
              </p>
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1.5 text-center text-xs">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left text-[10px] font-bold uppercase text-slate-400">
                        Actual \ Pred
                      </th>
                      {evaluation.labels.map((label) => (
                        <th key={label} className="p-1.5 font-bold text-slate-700">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.confusionMatrix.map((row, i) => {
                      const rowSum = row.reduce((a, b) => a + b, 0) || 1;
                      return (
                        <tr key={evaluation.labels[i]}>
                          <th className="whitespace-nowrap p-1.5 text-left font-bold text-slate-700">
                            {evaluation.labels[i]}
                          </th>
                          {row.map((val, j) => {
                            const diag = i === j;
                            const ratio = val / maxMatrixVal;
                            const bg = diag
                              ? `rgba(13, 148, 136, ${Math.max(0.16, ratio * 0.92)})`
                              : `rgba(244, 63, 94, ${val === 0 ? 0.05 : Math.max(0.1, ratio * 0.55)})`;
                            const light = diag && ratio > 0.55;
                            return (
                              <td
                                key={`${i}-${j}`}
                                style={{ backgroundColor: bg }}
                                className={`rounded-xl p-3 ${
                                  light ? "text-white" : "text-slate-900"
                                }`}
                              >
                                <div className="text-base font-extrabold tabular-nums">
                                  {val}
                                </div>
                                <div
                                  className={`text-[10px] tabular-nums ${
                                    light ? "text-teal-50" : "text-slate-500"
                                  }`}
                                >
                                  {((val / rowSum) * 100).toFixed(1)}%
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                ROC–AUC Curve
              </p>
              <RocCurveSvg series={evaluation.rocCurves} />
            </div>
          </div>
        </section>

        {/* Source Breakdown Strip + Controls */}
        <section className="flex flex-col gap-3.5 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by ID, patient name, result, or method..."
              className="w-full rounded-xl border-2 border-cyan-200/90 bg-white px-4 py-2.5 text-base font-semibold text-slate-950 outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-400/20 sm:max-w-md"
            />
            {methodEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {methodEntries.map(([method, cnt]) => (
                  <span
                    key={method}
                    className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50/80 px-3 py-1 text-xs font-bold text-teal-900"
                  >
                    {method}: <span className="font-extrabold tabular-nums">{cnt}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-teal-400 hover:bg-teal-50/50"
          >
            <svg className="h-4 w-4 text-teal-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh Data
          </button>
        </section>

        {error && (
          <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 text-base font-bold text-red-800 shadow-[0_0_18px_rgba(248,113,113,0.2)]">
            {error}
          </div>
        )}

        {/* Data Table */}
        <section className="overflow-hidden rounded-2xl border-2 border-cyan-100 bg-white shadow-[0_0_36px_rgba(56,189,248,0.12)]">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-gradient-to-r from-teal-50/90 via-cyan-50/70 to-slate-50 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                <tr>
                  <th className="px-4 py-3.5">ID</th>
                  <th className="px-4 py-3.5">Patient</th>
                  <th className="px-4 py-3.5">Hb</th>
                  <th className="px-4 py-3.5">RBC</th>
                  <th className="px-4 py-3.5">MCV</th>
                  <th className="px-4 py-3.5">MCH</th>
                  <th className="px-4 py-3.5">RDW</th>
                  <th className="px-4 py-3.5">Thalassemia</th>
                  <th className="px-4 py-3.5">Iron Def.</th>
                  <th className="px-4 py-3.5">Source</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-12 text-center text-base font-semibold text-slate-500">
                      Loading screening records...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-12 text-center text-base font-semibold text-slate-500">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r.id} className="transition duration-150 hover:bg-teal-50/45">
                      <td className="px-4 py-3.5 font-extrabold tabular-nums text-teal-700">
                        #{r.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-950">
                          {r.patient_name || "Anonymous"}
                        </div>
                        <div className="text-xs font-medium text-slate-500">
                          {r.age ?? "—"} yrs · {r.gender ?? "—"} · {r.created_at}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-extrabold tabular-nums text-slate-950">
                        {r.values.Hb ?? "—"}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">{r.values.RBC ?? "—"}</td>
                      <td className="px-4 py-3.5 tabular-nums">{r.values.MCV ?? "—"}</td>
                      <td className="px-4 py-3.5 tabular-nums">{r.values.MCH ?? "—"}</td>
                      <td className="px-4 py-3.5 font-semibold tabular-nums">
                        {r.values.RDW ?? "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${resultBadgeClass(
                            r.thalassemia_result
                          )}`}
                        >
                          {r.thalassemia_result || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-slate-800">
                        {r.iron_def_result || "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700">
                          {r.input_method || "manual"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setEditing(r)}
                          className="mr-3 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-extrabold text-teal-800 ring-1 ring-teal-200 transition hover:bg-teal-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-extrabold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg space-y-4 rounded-3xl border-2 border-teal-200 bg-white p-6 shadow-[0_0_48px_rgba(20,184,166,0.3)]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-xl font-extrabold text-slate-950">
                Edit Record #{editing.id}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3.5 text-sm">
              <label className="col-span-2 space-y-1.5">
                <span className="font-bold text-slate-700">Patient Name</span>
                <input
                  value={editing.patient_name}
                  onChange={(e) =>
                    setEditing({ ...editing, patient_name: e.target.value })
                  }
                  className="w-full rounded-xl border-2 border-cyan-200 bg-white px-3.5 py-2.5 font-semibold text-slate-950 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-400/20"
                />
              </label>

              {(["Hb", "RBC", "MCV", "MCH", "RDW"] as const).map((key) => (
                <label key={key} className="space-y-1.5">
                  <span className="font-bold text-slate-700">{key}</span>
                  <input
                    type="number"
                    step="any"
                    value={editing.values[key] ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        values: {
                          ...editing.values,
                          [key]: e.target.value === "" ? null : Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-xl border-2 border-cyan-200 bg-white px-3.5 py-2.5 font-bold tabular-nums text-slate-950 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-400/20"
                  />
                </label>
              ))}

              <label className="space-y-1.5">
                <span className="font-bold text-slate-700">Age</span>
                <input
                  type="number"
                  step="any"
                  value={editing.age ?? ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      age: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border-2 border-cyan-200 bg-white px-3.5 py-2.5 font-bold tabular-nums text-slate-950 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-400/20"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_0_20px_rgba(20,184,166,0.35)] hover:brightness-105 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}