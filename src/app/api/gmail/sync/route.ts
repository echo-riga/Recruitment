import { NextResponse } from "next/server";
import { authenticated } from "@/lib/auth";
import { syncGmailInbox } from "@/lib/gmail";

export const maxDuration = 60;

export async function POST() {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    return NextResponse.json(await syncGmailInbox(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to sync Gmail." },
      { status: 503 },
    );
  }
}
