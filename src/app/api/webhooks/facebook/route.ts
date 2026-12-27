import { configured, pageKinds, pageCredentials } from "@/lib/facebook-pages";
import { events, matches, receive, signed } from "@/lib/facebook";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = process.env.FACEBOOK_VERIFY_TOKEN;
  const challenge = params.get("hub.challenge");
  if (
    !token ||
    params.get("hub.mode") !== "subscribe" ||
    !challenge ||
    !matches(params.get("hub.verify_token") ?? "", token)
  )
    return new Response("Forbidden", { status: 403 });
  return new Response(challenge, {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const pages = pageKinds
    .filter((kind) => configured(kind))
    .map((kind) => pageCredentials(kind)!.id);
  if (!pages.length) {
    console.error("Messenger credentials incomplete");
    return new Response(null, { status: 503 });
  }
  const raw = Buffer.from(await request.arrayBuffer());
  if (
    !signed(
      raw,
      request.headers.get("x-hub-signature-256") ?? "",
      process.env.FACEBOOK_APP_SECRET!.trim(),
    )
  ) {
    console.warn("Messenger webhook signature rejected");
    return new Response(null, { status: 403 });
  }
  try {
    const incoming = events(JSON.parse(raw.toString("utf8")), pages, (reason) =>
      console.info("Messenger skipped event", reason),
    );
    console.info("Messenger signed webhook", { accepted: incoming.length });
    const sent = await receive(incoming);
    console.info("Messenger completed", { sent });
    return new Response("EVENT_RECEIVED");
  } catch (error) {
    console.error(
      "Messenger webhook failed",
      error instanceof Error ? error.name : "Unknown",
    );
    return new Response(null, { status: 503 });
  }
}
