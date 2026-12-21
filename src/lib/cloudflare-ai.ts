import type { z } from "zod";

function configuration() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) return;
  return {
    token,
    url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
    model: process.env.CLOUDFLARE_MODEL?.trim() || "@cf/openai/gpt-oss-120b",
  };
}

export function aiConfigured() {
  return !!configuration();
}

// A failed request returns control to the local rules. Never log applicant data.
export async function requestJson<T>(
  schema: z.ZodType<T>,
  system: string,
  input: object,
  timeoutMs: number,
  temperature = 0,
): Promise<T | undefined> {
  const config = configuration();
  if (!config) return;
  try {
    const response = await fetch(config.url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + config.token,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: config.model,
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(input) },
        ],
      }),
    });
    if (!response.ok) {
      console.warn(
        "Workers AI unavailable, using local rules",
        response.status,
      );
      return;
    }
    const data = await response.json();
    const content = data.choices[0].message.content;
    return schema.parse(
      typeof content === "string" ? JSON.parse(content) : content,
    );
  } catch {
    console.warn(
      "Workers AI unavailable or invalid response, using local rules",
    );
    return;
  }
}
