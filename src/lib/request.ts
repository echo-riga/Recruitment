/** Let progress feedback paint before spreadsheet processing blocks the main thread. */
export function paintLoadingState(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

/** All browser requests finish with a response or a user-readable error. */
export async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 30_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => {
      throw new Error(
        "The server returned an unexpected response. Please try again.",
      );
    });
    if (!response.ok)
      throw new Error(
        typeof data?.error === "string"
          ? data.error
          : "Unable to complete the request. Please try again.",
      );
    return data as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(
        "The request took too long. Reload to check the latest records before trying again.",
      );
    if (error instanceof TypeError)
      throw new Error(
        "Unable to reach the server. Check your connection and try again.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function updateRecordNotes(
  kind: "client" | "recruit",
  record: { id: string; notes: string },
  notes: string,
) {
  return requestJson<unknown>("/api/notes", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind,
      id: record.id,
      previous: record.notes,
      notes,
    }),
  });
}
