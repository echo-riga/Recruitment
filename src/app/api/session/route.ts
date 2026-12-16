import { NextRequest, NextResponse } from "next/server";
import { authenticated, authConfigured, createSession } from "@/lib/auth";
export async function GET() {
  return NextResponse.json(
    {
      mode: process.env.DATABASE_URL ? "live" : "demo",
      authenticated: await authenticated(),
      configured: authConfigured(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  if (!authConfigured())
    return NextResponse.json(
      { error: "Configure the session secret first." },
      { status: 503 },
    );
  const response = NextResponse.json({ ok: true });
  response.cookies.set("rdfs-session", await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 28800,
  });
  return response;
}
export async function DELETE(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const response = NextResponse.json({ ok: true });
  response.cookies.delete("rdfs-session");
  return response;
}
