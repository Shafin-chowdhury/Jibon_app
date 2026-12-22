import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await context.params;
  try {
    const formData = await req.formData();
    const upstream = await fetch(`${BACKEND_URL}/api/phone-upload/${sessionId}`, {
      method: "POST",
      body: formData,
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upstream proxy error";
    return NextResponse.json({ detail: message }, { status: 502 });
  }
}