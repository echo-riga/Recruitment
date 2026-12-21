import { NextRequest, NextResponse } from "next/server";
import {
  authConfigured,
  createSession,
  matchesAdmin,
  sameOrigin,
  sessionRemaining,
  sessionSeconds,
} from "@/lib/auth";
export async function GET() {
  const remaining = await sessionRemaining();
  return NextResponse.json(
    {
      mode:
        process.env.DATABASE_URL || process.env.NODE_ENV === "production"
          ? "live"
          : "demo",
      authenticated: remaining > 0,
      configured: !!process.env.DATABASE_URL && authConfigured(),
      remaining,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(req: NextRequest) {
  if (!sameOrigin(req))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  if (!process.env.DATABASE_URL || !authConfigured())
    return NextResponse.json(
      { error: "Administrator sign-in is not configured." },
      { status: 503 },
    );
  const body = await req.json().catch(() => null);
  if (!matchesAdmin(body?.email, body?.password))
    return NextResponse.json(
      { error: "Incorrect email or password." },
      { status: 401 },
    );
  const response = NextResponse.json(
    { ok: true, remaining: sessionSeconds },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set("rdfs-session", await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: sessionSeconds,
  });
  return response;
}
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const response = NextResponse.json({ ok: true });
  response.cookies.delete("rdfs-session");
  return response;
}
