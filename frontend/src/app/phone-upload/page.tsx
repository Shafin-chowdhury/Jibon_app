"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

async function parseJsonSafe(res: Response) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      `Could not parse server response (HTTP ${res.status}). Confirm both laptop and phone are on the same Wi-Fi.`
    );
  }
}

async function compressImage(file: File, maxDim = 1600, quality = 0.85): Promise<File> {
  if (file.size <= 900 * 1024) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }));
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

function PhoneUploadContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session") || "";

  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [statusText, setStatusText] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>("");
  const [extracted, setExtracted] = useState<Record<string, number | null> | null>(null);
  const [rejected, setRejected] = useState<Record<string, string>>({});

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const rawFile = input.files?.[0];
    if (!rawFile) {
      setStatusText("No file returned by browser.");
      return;
    }

    if (!sessionId) {
      setError("Missing session code. Please scan the QR code from the laptop screen again.");
      input.value = "";
      return;
    }

    const nextPreview = URL.createObjectURL(rawFile);
    setPreviewUrl(nextPreview);
    setUploading(true);
    setError("");
    setExtracted(null);
    setRejected({});
    setStatusText("Preparing photo...");

    try {
      const uploadFile = await compressImage(rawFile);
      setStatusText(
        `Uploading (${Math.max(1, Math.round(uploadFile.size / 1024))} KB)...`
      );

      const fd = new FormData();
      fd.append("file", uploadFile);

      const res = await fetch(`/api/phone-upload/${sessionId}`, {
        method: "POST",
        body: fd,
      });

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data.detail || `Upload failed (HTTP ${res.status}).`);
      }

      setExtracted(data.values || {});
      setRejected(data.rejected || {});
      setStatusText("Upload complete.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload image.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  const rejectedList = Object.values(rejected);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-bold">JIBON Phone Upload</h1>
          <p className="text-xs text-slate-600">
            Capture or choose a clear photo of the printed CBC report.
          </p>
          <p className="break-all text-[11px] text-slate-400">
            Session: {sessionId || "MISSING"}
          </p>
        </div>

        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-teal-600 transition hover:bg-teal-700">
            <span className="flex w-full items-center justify-center px-4 py-4 text-sm font-semibold text-white">
              {uploading ? "Uploading..." : "Take Photo with Camera"}
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={uploading}
              onChange={handleUpload}
              aria-label="Take Photo with Camera"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>

          <div className="relative overflow-hidden rounded-xl border border-teal-600 transition hover:bg-teal-50">
            <span className="flex w-full items-center justify-center px-4 py-4 text-sm font-semibold text-teal-700">
              {uploading ? "Uploading..." : "Choose from Gallery"}
            </span>
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={handleUpload}
              aria-label="Choose from Gallery"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        {statusText && (
          <p className="text-center text-xs text-slate-600">{statusText}</p>
        )}

        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="CBC report preview"
            className="max-h-64 w-full rounded-lg border border-slate-200 object-contain"
          />
        )}

        {uploading && (
          <p className="text-center text-sm font-medium text-teal-700">
            Uploading &amp; scanning with OCR...
          </p>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {extracted && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-semibold text-emerald-800">Sent to your laptop screen!</p>
              <p className="text-xs text-emerald-900">
                Hb: {extracted.Hb ?? "—"} | RBC: {extracted.RBC ?? "—"} | MCV:{" "}
                {extracted.MCV ?? "—"} | MCH: {extracted.MCH ?? "—"} | RDW:{" "}
                {extracted.RDW ?? "—"}
              </p>
            </div>

            {rejectedList.length > 0 && (
              <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-800">
                  Needs manual review on laptop:
                </p>
                {rejectedList.map((msg, i) => (
                  <p key={i} className="text-[11px] text-amber-900">
                    - {msg}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default function PhoneUploadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <PhoneUploadContent />
    </Suspense>
  );
}