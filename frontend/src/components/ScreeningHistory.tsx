"use client";

import { useMemo, useState } from "react";
import type { ScreeningRecord } from "@/lib/screenings";

export interface RocPoint {
  fpr: number;
  tpr: number;
}

export interface RocSeries {
  label: string;
  auc: number;
  color: string;
  points: RocPoint[];
}

export interface EvaluationData {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  specificity?: number;
  labels: string[];
  confusionMatrix: number[][];
  rocCurves: RocSeries[];
}

interface ScreeningHistoryProps {
  records: ScreeningRecord[];
  evaluation?: EvaluationData;
}

const DEFAULT_EVALUATION: EvaluationData = {
  accuracy: 0.942,
  precision: 0.935,
  recall: 0.928,
  f1: 0.931,
  specificity: 0.961,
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

function badgeClass(result: string | null | undefined) {
  const r = (result || "").toLowerCase();
  if (r.includes("beta") || r.includes("thal")) {
    return "bg-sky-50 text-sky-800 ring-1 ring-sky-200";
  }
  if (r.includes("hbe") || r.includes("trait")) {
    return "bg-amber-50 text-amber-800 ring-1 ring-amber-200";
  }
  if (r.includes("normal")) {
    return "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200";
  }
  return "bg-slate-100 text-slate-700 ring-1 ring-slate-200";
}

function RocCurveChart({ series }: { series: RocSeries[] }) {
  const size = 280;
  const pad = 38;
  const plot = size - pad * 2;

  const toX = (fpr: number) => pad + fpr * plot;
  const toY = (tpr: number) => pad + (1 - tpr) * plot;

  return (
    <div className="flex flex-col gap-3">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[340px] mx-auto overflow-visible"
        role="img"
        aria-label="ROC-AUC Curve"
      >
        {/* Grid lines */}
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

        {/* Random baseline diagonal */}
        <line
          x1={toX(0)}
          y1={toY(0)}
          x2={toX(1)}
          y2={toY(1)}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />

        {/* ROC curves */}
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

        {/* Axis labels */}
        <text
          x={pad + plot / 2}
          y={size - 6}
          textAnchor="middle"
          className="fill-slate-600 text-[10px] font-semibold"
        >
          False Positive Rate (1 − Specificity)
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

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {series.map((s) => (
          <span
            key={s.label}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            {s.label} · AUC{" "}
            <span className="tabular-nums font-bold text-slate-900">
              {s.auc.toFixed(3)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function ScreeningHistory({
  records,
  evaluation,
}: ScreeningHistoryProps) {
  const [activeTab, setActiveTab] = useState<"all" | "history" | "evaluation">(
    "all"
  );
  const [query, setQuery] = useState("");
  const isSampleEval = !evaluation;
  const evalData = evaluation ?? DEFAULT_EVALUATION;

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (rec) =>
        (rec.patient_name || "Anonymous").toLowerCase().includes(q) ||
        (rec.prediction || "").toLowerCase().includes(q) ||
        String(rec.id).includes(q)
    );
  }, [records, query]);

  const maxCell = useMemo(() => {
    return Math.max(
      1,
      ...evalData.confusionMatrix.flatMap((row) => row.map((v) => v))
    );
  }, [evalData.confusionMatrix]);

  const totalSamples = useMemo(() => {
    return evalData.confusionMatrix.reduce(
      (sum, row) => sum + row.reduce((a, b) => a + b, 0),
      0
    );
  }, [evalData.confusionMatrix]);

  return (
    <div className="space-y-6">
      {/* Header & View Switcher */}
      <div className="flex flex-col gap-3 rounded-2xl border border-teal-100 bg-white p-5 shadow-[0_8px_30px_rgb(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
            Results &amp; Model Evaluation
          </h2>
          <p className="text-xs font-medium text-slate-500">
            Screening history, confusion matrix, ROC–AUC curve, and validation
            metrics.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          {(
            [
              ["all", "Overview"],
              ["evaluation", "Evaluation"],
              ["history", "History"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                activeTab === id
                  ? "bg-white text-teal-700 shadow-sm ring-1 ring-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* EVALUATION SECTION */}
      {(activeTab === "all" || activeTab === "evaluation") && (
        <section className="space-y-5">
          {isSampleEval && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs font-medium text-amber-800">
              Showing placeholder evaluation data until the{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                evaluation
              </code>{" "}
              prop is connected to your backend{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                evaluate.py
              </code>{" "}
              output.
            </div>
          )}

          {/* Metric KPI Cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {[
              {
                label: "Accuracy",
                value: `${(evalData.accuracy * 100).toFixed(1)}%`,
                accent: "from-teal-500 to-cyan-500",
              },
              {
                label: "Precision",
                value: `${(evalData.precision * 100).toFixed(1)}%`,
                accent: "from-sky-500 to-blue-500",
              },
              {
                label: "Recall / Sens.",
                value: `${(evalData.recall * 100).toFixed(1)}%`,
                accent: "from-emerald-500 to-teal-500",
              },
              {
                label: "F1-Score",
                value: `${(evalData.f1 * 100).toFixed(1)}%`,
                accent: "from-indigo-500 to-sky-500",
              },
              {
                label: "Specificity",
                value:
                  evalData.specificity != null
                    ? `${(evalData.specificity * 100).toFixed(1)}%`
                    : "—",
                accent: "from-amber-500 to-orange-500",
              },
            ].map((m) => (
              <div
                key={m.label}
                className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_8px_24px_rgb(15,23,42,0.04)]"
              >
                <div
                  className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${m.accent}`}
                />
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {m.label}
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">
                  {m.value}
                </p>
              </div>
            ))}
          </div>

          {/* Confusion Matrix + ROC-AUC Side by Side */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Confusion Matrix Card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_8px_30px_rgb(15,23,42,0.04)]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Confusion Matrix
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Rows: Actual class · Columns: Predicted class (n ={" "}
                    {totalSamples})
                  </p>
                </div>
                <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-teal-700 ring-1 ring-teal-200">
                  Validation
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1.5 text-center text-xs">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-[10px] font-bold uppercase text-slate-400">
                        Actual \ Pred
                      </th>
                      {evalData.labels.map((label) => (
                        <th
                          key={label}
                          className="p-2 text-[11px] font-bold text-slate-700"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {evalData.confusionMatrix.map((row, i) => {
                      const rowTotal = row.reduce((a, b) => a + b, 0) || 1;
                      return (
                        <tr key={evalData.labels[i]}>
                          <th className="p-2 text-left text-[11px] font-bold text-slate-700 whitespace-nowrap">
                            {evalData.labels[i]}
                          </th>
                          {row.map((val, j) => {
                            const isDiag = i === j;
                            const intensity = val / maxCell;
                            const bg = isDiag
                              ? `rgba(13, 148, 136, ${Math.max(0.14, intensity * 0.92)})`
                              : `rgba(244, 63, 94, ${val === 0 ? 0.04 : Math.max(0.08, intensity * 0.55)})`;
                            const textLight = isDiag && intensity > 0.55;
                            return (
                              <td
                                key={`${i}-${j}`}
                                style={{ backgroundColor: bg }}
                                className={`rounded-xl p-3 transition hover:scale-[1.03] ${
                                  textLight ? "text-white" : "text-slate-900"
                                }`}
                              >
                                <div className="text-base font-extrabold tabular-nums">
                                  {val}
                                </div>
                                <div
                                  className={`text-[10px] tabular-nums font-medium ${
                                    textLight
                                      ? "text-teal-50"
                                      : "text-slate-500"
                                  }`}
                                >
                                  {((val / rowTotal) * 100).toFixed(1)}%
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

            {/* ROC-AUC Curve Card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_8px_30px_rgb(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    ROC–AUC Curve
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    One-vs-rest receiver operating characteristic curves
                  </p>
                </div>
                <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-700 ring-1 ring-sky-200">
                  Macro AUC{" "}
                  {(
                    evalData.rocCurves.reduce((acc, s) => acc + s.auc, 0) /
                    Math.max(1, evalData.rocCurves.length)
                  ).toFixed(3)}
                </span>
              </div>

              <RocCurveChart series={evalData.rocCurves} />
            </div>
          </div>
        </section>
      )}

      {/* HISTORY TABLE SECTION */}
      {(activeTab === "all" || activeTab === "history") && (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">
              Saved Screening Records ({filteredRecords.length})
            </h3>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by ID, name, or result..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 sm:max-w-xs"
            />
          </div>

          {records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No saved screenings yet. Run AI Screening to store records with
              IDs 1, 2, 3...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_8px_30px_rgb(15,23,42,0.04)]">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Age</th>
                    <th className="px-4 py-3">Hb</th>
                    <th className="px-4 py-3">RBC</th>
                    <th className="px-4 py-3">MCV</th>
                    <th className="px-4 py-3">MCH</th>
                    <th className="px-4 py-3">RDW-CV</th>
                    <th className="px-4 py-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {filteredRecords.map((rec) => (
                    <tr
                      key={rec.id}
                      className="transition hover:bg-teal-50/40"
                    >
                      <td className="px-4 py-3 font-bold tabular-nums text-teal-700">
                        #{rec.id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {rec.patient_name || "Anonymous"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.age ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {rec.values.Hb ?? "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.values.RBC ?? "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.values.MCV ?? "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.values.MCH ?? "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.values.RDW ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${badgeClass(
                            rec.prediction
                          )}`}
                        >
                          {rec.prediction || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}