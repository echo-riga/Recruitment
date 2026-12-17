import { NextResponse } from "next/server";
import { syncGmailInbox } from "@/lib/gmail";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return new Response("Forbidden", { status: 403 });
  try {
    return NextResponse.json(await syncGmailInbox(true), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Scheduled Gmail sync failed", error instanceof Error ? error.name : "Unknown");
    return NextResponse.json({ error: "Gmail sync failed." }, { status: 503 });
  }
}
