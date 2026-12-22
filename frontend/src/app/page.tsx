"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  CBC_LIMITS,
  NumericFieldKey,
  isAllowedPartialDecimal,
  validateAllNumeric,
  validateNumericField,
} from "@/lib/validation";

type Mode = "ocr" | "manual";

type FormState = {
  name: string;
  age: string;
  gender: "Male" | "Female";
  hb: string;
  rbc: string;
  mcv: string;
  mch: string;
  rdw: string;
};

type PredictionResult = {
  record_id: number;
  timestamp: string;
  thalassemia_result: string;
  iron_def_result: string;
  indices: { mentzer: number; green_king: number; shine_lal: number };
};

const INITIAL_FORM: FormState = {
  name: "",
  age: "",
  gender: "Male",
  hb: "",
  rbc: "",
  mcv: "",
  mch: "",
  rdw: "",
};

const CBC_FIELDS: NumericFieldKey[] = ["hb", "rbc", "mcv", "mch", "rdw"];

function makeSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function parseJsonSafe(res: Response) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      "Could not reach the Python backend. Confirm uvicorn is running on port 8000."
    );
  }
}

export default function HomePage() {
  const [mode, setMode] = useState<Mode>("ocr");
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [inputMethod, setInputMethod] = useState<string>("Manual");
  const [rawText, setRawText] = useState<string>("");
  const [scanning, setScanning] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [error, setError] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [result, setResult] = useState<PredictionResult | null>(null);

  const [qrOpen, setQrOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>("");
  const [phoneOrigin, setPhoneOrigin] = useState<string>("");

  const applyOcrValues = useCallback(
    (
      values: Record<string, number | null>,
      rejected: Record<string, string> | undefined,
      text: string,
      methodLabel: string
    ) => {
      const keyMap: Record<string, NumericFieldKey> = {
        Hb: "hb",
        RBC: "rbc",
        MCV: "mcv",
        MCH: "mch",
        RDW: "rdw",
      };

      const nextErrors: Record<string, string> = {};
      const updates: Partial<FormState> = {};

      Object.entries(keyMap).forEach(([ocrKey, fieldKey]) => {
        const val = values?.[ocrKey];
        if (val !== null && val !== undefined) {
          const strVal = String(val);
          const err = validateNumericField(fieldKey, strVal);
          if (err) {
            updates[fieldKey] = "";
            nextErrors[fieldKey] = err;
          } else {
            updates[fieldKey] = strVal;
          }
        } else {
          updates[fieldKey] = "";
          if (rejected?.[fieldKey]) {
            nextErrors[fieldKey] = rejected[fieldKey];
          }
        }
      });

      setForm((prev) => ({ ...prev, ...updates }));
      setFieldErrors(nextErrors);
      setRawText(text || "");
      setInputMethod(methodLabel);

      const rejectedCount = Object.keys(nextErrors).length;
      setNotice(
        rejectedCount > 0
          ? `OCR finished: ${rejectedCount} field(s) need review.`
          : "All CBC values extracted. Enter Age & Gender, then run screening."
      );
      setError("");
    },
    []
  );

  const handleNumericChange = (key: NumericFieldKey, nextRaw: string) => {
    if (!isAllowedPartialDecimal(nextRaw)) {
      setFieldErrors((prev) => ({
        ...prev,
        [key]: `Only positive numbers and one decimal point are allowed for ${CBC_LIMITS[key].label}.`,
      }));
      return;
    }

    setForm((prev) => ({ ...prev, [key]: nextRaw }));
    setResult(null);

    if (nextRaw === "" || nextRaw.endsWith(".")) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      return;
    }

    const err = validateNumericField(key, nextRaw);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (err) copy[key] = err;
      else delete copy[key];
      return copy;
    });
  };

  const handleNumericBlur = (key: NumericFieldKey) => {
    if (!form[key].trim()) return;
    const err = validateNumericField(key, form[key]);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (err) copy[key] = err;
      else delete copy[key];
      return copy;
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setScanning(true);
    setError("");
    setNotice("");
    setResult(null);

    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/ocr", { method: "POST", body: fd });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.detail || "OCR scan failed.");
      applyOcrValues(data.values, data.rejected, data.raw_text, "OCR");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not scan the image.");
    } finally {
      setScanning(false);
    }
  };

  const openPhoneQr = async () => {
    const id = makeSessionId();
    setSessionId(id);
    setError("");
    setNotice("");
    setQrOpen(true);

    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      try {
        const res = await fetch("/api/network-info");
        const data = await parseJsonSafe(res);
        const port = window.location.port ? `:${window.location.port}` : "";
        setPhoneOrigin(`${window.location.protocol}//${data.lan_ip}${port}`);
      } catch {
        setPhoneOrigin(window.location.origin);
      }
    } else {
      setPhoneOrigin(window.location.origin);
    }
  };

  const closePhoneQr = () => {
    if (sessionId) {
      fetch(`/api/phone-upload/${sessionId}`, { method: "DELETE" }).catch(() => {});
    }
    setQrOpen(false);
    setSessionId("");
  };

  useEffect(() => {
    if (!qrOpen || !sessionId) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/phone-upload/${sessionId}`);
        const data = await parseJsonSafe(res);
        if (data.status === "done") {
          applyOcrValues(data.values, data.rejected, data.raw_text, "OCR (Phone QR)");
          fetch(`/api/phone-upload/${sessionId}`, { method: "DELETE" }).catch(() => {});
          setQrOpen(false);
          setSessionId("");
        }
      } catch {
        // Ignore transient polling errors while waiting
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [qrOpen, sessionId, applyOcrValues]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);

    const errors = validateAllNumeric({
      age: form.age,
      hb: form.hb,
      rbc: form.rbc,
      mcv: form.mcv,
      mch: form.mch,
      rdw: form.rdw,
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors as Record<string, string>);
      const hasEmpty = (["age", ...CBC_FIELDS] as NumericFieldKey[]).some(
        (k) => form[k].trim() === ""
      );
      setError(
        hasEmpty
          ? "All required CBC parameters must be completed."
          : "One or more values are outside the accepted input range."
      );
      return;
    }

    setFieldErrors({});
    setPredicting(true);
    try {
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          age: form.age.trim(),
          gender: form.gender,
          hb: form.hb.trim(),
          rbc: form.rbc.trim(),
          mcv: form.mcv.trim(),
          mch: form.mch.trim(),
          rdw: form.rdw.trim(),
          input_method: mode === "manual" ? "Manual" : inputMethod,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (data.field_errors) setFieldErrors(data.field_errors);
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Please check that all values are within valid ranges."
        );
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prediction failed.");
    } finally {
      setPredicting(false);
    }
  };

  const phoneUploadUrl =
    phoneOrigin && sessionId
      ? `${phoneOrigin.replace(/\/$/, "")}/phone-upload?session=${sessionId}`
      : "";

  const inputClass = (key: string) =>
    `w-full rounded-2xl border-2 px-4 py-3 text-xl font-extrabold tabular-nums transition duration-200 focus:outline-none focus:ring-4 ${
      fieldErrors[key]
        ? "border-red-400 bg-red-50 text-red-950 placeholder:text-red-300 focus:border-red-500 focus:ring-red-500/15"
        : "border-slate-200 bg-white text-slate-950 placeholder:text-slate-400 hover:border-teal-300 focus:border-teal-500 focus:ring-teal-400/20"
    }`;

  return (
    <div className="relative min-h-screen bg-white text-slate-950 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden">
      <style jsx global>{`
        @keyframes rbc-drift-a {
          0%, 100% {
            transform: translate3d(0, 0, 0) rotate(-4deg) scale(1);
          }
          50% {
            transform: translate3d(10px, -16px, 0) rotate(5deg) scale(1.04);
          }
        }
        @keyframes rbc-drift-b {
          0%, 100% {
            transform: translate3d(0, 0, 0) rotate(5deg) scale(1);
          }
          50% {
            transform: translate3d(-12px, -12px, 0) rotate(-4deg) scale(1.03);
          }
        }
        @keyframes float-fast {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-8px) scale(1.05); }
        }
        @keyframes pulse-ring {
          0% { transform: scale(0.95); opacity: 0.5; }
          50% { transform: scale(1.08); opacity: 0.8; }
          100% { transform: scale(0.95); opacity: 0.5; }
        }
        @keyframes scan-line {
          0% { top: 0%; opacity: 0.8; }
          50% { top: 100%; opacity: 1; }
          100% { top: 0%; opacity: 0.8; }
        }
        @keyframes slide-up {
          from { transform: translateY(16px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .jibon-png-a {
          animation: rbc-drift-a 7.5s ease-in-out infinite;
          will-change: transform;
        }
        .jibon-png-b {
          animation: rbc-drift-b 9s ease-in-out infinite 1.2s;
          will-change: transform;
        }
        .animate-float-3 { animation: float-fast 5s ease-in-out infinite 0.5s; }
        .animate-pulse-ring { animation: pulse-ring 3s ease-in-out infinite; }
        .animate-scan { animation: scan-line 2.5s ease-in-out infinite; }
        .animate-slide-up { animation: slide-up 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        @media (prefers-reduced-motion: reduce) {
          .jibon-png-a,
          .jibon-png-b {
            animation: none;
          }
        }
      `}</style>

      {/* Glowing Soft Background Halos */}
      <div className="pointer-events-none fixed -top-28 -left-24 z-0 h-96 w-96 rounded-full bg-teal-300/20 blur-3xl animate-pulse-ring" />
      <div className="pointer-events-none fixed top-12 right-0 z-0 h-96 w-96 rounded-full bg-sky-300/20 blur-3xl animate-pulse-ring" />

      {/* Animated Blood-Related PNGs (place both in frontend/public/) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bloodbag.jpeg"
        alt=""
        aria-hidden="true"
        className="jibon-png-a pointer-events-none fixed top-24 right-6 z-0 h-100 w-100 rounded-full object-contain mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />

      
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bloods.png"
        alt=""
        aria-hidden="true"
        className="jibon-png-b pointer-events-none fixed bottom-10 left-6 z-0 h-32 w-32 rounded-full object-contain  mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />
      <img
        src="/bloods.png"
        alt=""
        aria-hidden="true"
        className="jibon-png-b pointer-events-none fixed bottom-10 left-6 z-0 h-32 w-32 rounded-full object-contain  mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />
      <img
        src="/bloods.png"
        alt=""
        aria-hidden="true"
        className="jibon-png-b pointer-events-none fixed bottom-10 left-6 z-0 h-32 w-32 rounded-full object-contain  mix-blend-multiply select-none [mask-image:radial-gradient(circle,black_60%,transparent_100%)]"
      />

      {/* Header */}
      <header className="relative z-10 shrink-0 border-b border-teal-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-500 text-white shadow-[0_0_24px_rgba(20,184,166,0.35)] animate-float-3">
              <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
              </svg>
              <span className="absolute -top-1 -right-1 flex h-4 w-4">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
                <span className="relative inline-flex h-4 w-4 rounded-full bg-teal-500" />
              </span>
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
                  JIBON AI Screening
                </h1>
                <span className="hidden rounded-full border-2 border-teal-300 bg-teal-50 px-3 py-1 text-sm font-extrabold text-teal-800 shadow-[0_0_16px_rgba(45,212,191,0.35)] sm:inline-flex">
                  Hematology Pre-Screening
                </span>
              </div>
              <p className="text-base font-semibold text-slate-600">
                AI Thalassemia &amp; Iron Deficiency Screening Tool
              </p>
            </div>
          </div>

          <Link
            href="/admin"
            className="group inline-flex items-center gap-2.5 rounded-xl border-2 border-cyan-200 bg-white px-5 py-3 text-lg font-bold text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.18)] transition duration-200 hover:border-teal-500 hover:bg-teal-50/50 hover:shadow-[0_0_24px_rgba(20,184,166,0.25)]"
          >
            <svg className="h-6 w-6 text-teal-600 transition-transform group-hover:scale-110" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-10h8V3h-8v8z" />
            </svg>
            Admin Console
          </Link>
        </div>
      </header>

      {/* Main Responsive Grid */}
      <main className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-5 px-6 py-4 lg:min-h-0 lg:grid-cols-12">
        {/* Left Column: Mode Selector & Capture / OCR Panel */}
        <section className="flex flex-col gap-4 lg:col-span-5 lg:min-h-0">
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setMode("ocr")}
              className={`flex transform flex-col items-start gap-2.5 rounded-2xl border-2 p-5 text-left transition duration-300 active:scale-98 ${
                mode === "ocr"
                  ? "scale-102 border-teal-500 bg-gradient-to-br from-teal-50/80 via-cyan-50/40 to-white shadow-[0_0_32px_rgba(20,184,166,0.28)]"
                  : "border-slate-200 bg-white shadow-sm hover:border-teal-400 hover:shadow-md"
              }`}
            >
              <svg className="h-8 w-8 text-teal-600 drop-shadow-[0_0_8px_rgba(20,184,166,0.45)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7V4h3M20 7V4h-3M4 17v3h3M20 17v3h-3M8 12h8" />
              </svg>
              <span className="text-xl font-black text-slate-950">OCR Scan</span>
              <span className="text-sm font-semibold text-slate-600">Camera, file, or QR code</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("manual");
                setInputMethod("Manual");
              }}
              className={`flex transform flex-col items-start gap-2.5 rounded-2xl border-2 p-5 text-left transition duration-300 active:scale-98 ${
                mode === "manual"
                  ? "scale-102 border-sky-500 bg-gradient-to-br from-sky-50/80 via-teal-50/30 to-white shadow-[0_0_32px_rgba(56,189,248,0.28)]"
                  : "border-slate-200 bg-white shadow-sm hover:border-sky-400 hover:shadow-md"
              }`}
            >
              <svg className="h-8 w-8 text-sky-600 drop-shadow-[0_0_8px_rgba(56,189,248,0.4)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              <span className="text-xl font-black text-slate-950">Manual Entry</span>
              <span className="text-sm font-semibold text-slate-600">Direct parameter entry</span>
            </button>
          </div>

          {mode === "ocr" ? (
            <div className="flex flex-1 flex-col justify-between gap-5 rounded-2xl border-2 border-teal-100 bg-white/95 p-6 shadow-[0_0_36px_rgba(20,184,166,0.12)] lg:min-h-0">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-extrabold text-slate-950">Upload CBC Report</h2>
                  <span className="rounded-full bg-sky-50 px-3.5 py-1 text-xs font-extrabold text-sky-700 ring-1 ring-sky-200">
                    JPG · PNG · WEBP
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3.5">
                  <label className="relative flex cursor-pointer items-center justify-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-teal-500 to-cyan-500 px-5 py-4 text-xl font-extrabold text-white shadow-[0_0_24px_rgba(20,184,166,0.42)] transition duration-200 hover:brightness-105 active:scale-98">
                    <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <circle cx="12" cy="13" r="3" />
                    </svg>
                    Take Photo (Camera)
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3.5">
                    <label className="flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl border-2 border-teal-300 bg-teal-50/80 px-4 py-3.5 text-base font-extrabold text-teal-900 shadow-[0_0_16px_rgba(45,212,191,0.22)] transition hover:bg-teal-100">
                      <svg className="h-6 w-6 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                      Upload Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={openPhoneQr}
                      className="flex items-center justify-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3.5 text-base font-extrabold text-white shadow-[0_0_18px_rgba(14,165,233,0.25)] transition hover:bg-slate-800"
                    >
                      <svg className="h-6 w-6 animate-pulse text-cyan-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 3h3m4 0h0m-4 4h4" />
                      </svg>
                      Phone QR
                    </button>
                  </div>
                </div>

                {scanning && (
                  <div className="relative overflow-hidden rounded-2xl border-2 border-teal-300 bg-teal-50/90 px-4 py-3.5 text-base font-extrabold text-teal-950 shadow-[0_0_20px_rgba(20,184,166,0.25)]">
                    <div className="animate-scan absolute left-0 h-1 w-full bg-teal-500" />
                    Scanning CBC report with OCR...
                  </div>
                )}
              </div>

              {rawText && (
                <details className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-3 text-sm text-slate-800">
                  <summary className="cursor-pointer font-bold">View Raw OCR Text</summary>
                  <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 font-mono text-xs text-slate-800 ring-1 ring-cyan-200">
                    {rawText}
                  </pre>
                </details>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center rounded-2xl border-2 border-sky-200 bg-gradient-to-br from-sky-50/80 to-white p-6 text-center shadow-[0_0_24px_rgba(56,189,248,0.18)]">
              <p className="text-2xl font-black text-slate-950">Direct Manual Mode</p>
              <p className="mt-2 text-base font-semibold text-slate-600">
                Enter parameters on the right and click Run AI Screening.
              </p>
            </div>
          )}

          {notice && (
            <div className="animate-slide-up rounded-2xl border-2 border-teal-300 bg-teal-50 px-4 py-3 text-base font-extrabold text-teal-950 shadow-[0_0_18px_rgba(20,184,166,0.22)]">
              {notice}
            </div>
          )}
          {error && (
            <div className="animate-slide-up rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 text-base font-extrabold text-red-800 shadow-[0_0_18px_rgba(248,113,113,0.2)]">
              {error}
            </div>
          )}
        </section>

        {/* Right Column: Patient & CBC Parameters + Screening Results */}
        <section className="flex flex-col gap-4 lg:col-span-7 lg:min-h-0">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-1 flex-col justify-between gap-4 rounded-2xl border-2 border-cyan-100 bg-white/95 p-5 shadow-[0_0_36px_rgba(56,189,248,0.13)]"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-2xl font-extrabold text-slate-950">
                  Patient &amp; CBC Parameters
                </h2>
                <span className="animate-pulse-ring rounded-full border-2 border-teal-200 bg-teal-50 px-4 py-1 text-sm font-extrabold text-teal-800">
                  {mode === "manual" ? "Manual" : inputMethod}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-base font-extrabold text-slate-900">
                    Full Name <span className="text-sm font-semibold text-slate-500">(Opt.)</span>
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Anonymous"
                    className="w-full rounded-2xl border-2 border-cyan-200/90 bg-white px-4 py-3 text-lg font-bold text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.08)] transition duration-200 focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-400/20"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-base font-extrabold text-slate-900">
                    Age (years)*{" "}
                    <span className="text-xs font-bold text-teal-700">
                      [{CBC_LIMITS.age.min}–{CBC_LIMITS.age.max}]
                    </span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={form.age}
                    onChange={(e) => handleNumericChange("age", e.target.value)}
                    onBlur={() => handleNumericBlur("age")}
                    placeholder={CBC_LIMITS.age.placeholder}
                    className={inputClass("age")}
                  />
                  {fieldErrors.age && (
                    <p className="mt-1 text-xs font-bold text-red-700">{fieldErrors.age}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-base font-extrabold text-slate-900">
                    Gender*
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, gender: e.target.value as "Male" | "Female" }))
                    }
                    className="w-full rounded-2xl border-2 border-cyan-200/90 bg-white px-4 py-3 text-lg font-bold text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.08)] transition duration-200 focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-400/20"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {CBC_FIELDS.map((key) => {
                  const rule = CBC_LIMITS[key];
                  return (
                    <div
                      key={key}
                      className="rounded-2xl border-2 border-teal-100/90 bg-gradient-to-b from-cyan-50/30 to-white p-3 shadow-[0_0_16px_rgba(20,184,166,0.08)]"
                    >
                      <label className="mb-1.5 block text-base font-extrabold text-slate-950">
                        {rule.label}*
                        <span className="block text-xs font-bold text-teal-800">
                          {rule.unit} ({rule.min}–{rule.max})
                        </span>
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={form[key]}
                        onChange={(e) => handleNumericChange(key, e.target.value)}
                        onBlur={() => handleNumericBlur(key)}
                        placeholder={rule.placeholder}
                        className={inputClass(key)}
                      />
                      {fieldErrors[key] && (
                        <p className="mt-1 text-xs font-bold leading-tight text-red-700">
                          {fieldErrors[key]}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={predicting}
              className="relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-teal-500 via-cyan-500 to-sky-500 px-6 py-4 text-xl font-extrabold text-white shadow-[0_0_28px_rgba(14,165,233,0.45)] transition duration-200 hover:brightness-105 active:scale-99 disabled:opacity-60"
            >
              <svg className="h-7 w-7 animate-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              {predicting ? "Running AI Models..." : "Run AI Screening"}
            </button>
          </form>

          {result && (
            <section className="animate-slide-up grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border-2 border-sky-300 bg-gradient-to-br from-sky-50/90 to-white p-5 shadow-[0_0_28px_rgba(56,189,248,0.28)]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-sky-700">
                  Thalassemia Screening
                </p>
                <p className="mt-1 text-2xl font-black text-slate-950">
                  {result.thalassemia_result}
                </p>
                <p className="mt-2 text-sm font-bold tabular-nums text-slate-700">
                  Mentzer <strong>{result.indices.mentzer}</strong> · GK{" "}
                  <strong>{result.indices.green_king}</strong> · SL{" "}
                  <strong>{result.indices.shine_lal}</strong>
                </p>
              </div>

              <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50/90 to-white p-5 shadow-[0_0_28px_rgba(251,191,36,0.28)]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-800">
                  Iron Deficiency Screening
                </p>
                <p className="mt-1 text-2xl font-black text-slate-950">
                  {result.iron_def_result}
                </p>
                <p className="mt-2 text-sm font-bold tabular-nums text-slate-700">
                  Saved Record #{result.record_id} · CBC indicator
                </p>
              </div>
            </section>
          )}
        </section>
      </main>

      {/* Phone QR Modal */}
      {qrOpen && (
        <div className="animate-slide-up fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-3xl border-2 border-teal-200 bg-white p-6 text-center shadow-[0_0_48px_rgba(20,184,166,0.35)]">
            <h3 className="text-2xl font-extrabold text-slate-950">Upload CBC from Phone</h3>
            <p className="text-base font-semibold text-slate-600">
              Scan on the same Wi-Fi to send your CBC photo here.
            </p>

            {phoneUploadUrl && (
              <div className="animate-pulse-ring mx-auto inline-block rounded-2xl border-2 border-teal-200 bg-white p-4 shadow-[0_0_24px_rgba(20,184,166,0.2)]">
                <QRCodeSVG value={phoneUploadUrl} size={210} />
              </div>
            )}

            <div className="text-left">
              <label className="mb-1 block text-sm font-bold text-slate-700">Base URL</label>
              <input
                type="text"
                value={phoneOrigin}
                onChange={(e) => setPhoneOrigin(e.target.value)}
                className="w-full rounded-xl border-2 border-cyan-200 bg-white px-3.5 py-2.5 text-base font-bold text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </div>

            <p className="animate-pulse text-base font-extrabold text-teal-800">
              Waiting for photo from phone...
            </p>

            <button
              type="button"
              onClick={closePhoneQr}
              className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base font-bold text-slate-800 transition duration-150 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}