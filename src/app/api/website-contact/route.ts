import {
  acceptWebsite,
  contactSender,
  websiteInput,
} from "@/lib/website-contact";

function cors(req: Request) {
  const origin = req.headers.get("origin");
  const allowed =
    process.env.CONTACT_WEBSITE_ORIGINS?.split(",").map((s) => s.trim()) ?? [];
  if (!origin || !allowed.includes(origin)) return;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
}

export function OPTIONS(req: Request) {
  const headers = cors(req);
  return new Response(null, { status: headers ? 204 : 403, headers });
}

export async function POST(req: Request) {
  const headers = cors(req);
  if (!headers) return new Response(null, { status: 403 });
  const reply = (status: number) =>
    Response.json({ received: status === 200 }, { headers, status });
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(415);
  if (Number(req.headers.get("content-length")) > 32000) return reply(413);
  const input = websiteInput.safeParse(await req.json().catch(() => null));
  if (!input.success) return reply(400);
  const sender = contactSender();
  if (!sender) return reply(503);
  const ip =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "local";
  try {
    const status = await acceptWebsite(input.data, ip, sender);
    return reply(status === "limited" ? 429 : 200);
  } catch {
    return reply(503);
  }
}
