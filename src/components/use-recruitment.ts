"use client";
import { useEffect, useState } from "react";
import {
  candidateSchema,
  reviewImport,
  summarize,
  type Candidate,
  type Activity,
  type Filters,
} from "@/lib/model";
import { sampleCandidates } from "@/lib/sample";
export function useRecruitment() {
  const [candidates, setCandidates] = useState<Candidate[]>([]),
    [activities, setActivities] = useState<Activity[]>([]),
    [mode, setMode] = useState<"loading" | "demo" | "live">("loading"),
    [signedIn, setSignedIn] = useState(false),
    [configured, setConfigured] = useState(true),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const refresh = async () => {
    const res = await fetch("/api/data", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    setCandidates(data.candidates);
    setActivities(data.activities);
  };
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/session", { cache: "no-store" });
        if (!res.ok)
          throw new Error("Unable to open the application. Please reload.");
        const data = await res.json();
        if (data.mode === "demo") {
          try {
            const stored = localStorage.getItem("rdfs-demo-v1");
            if (stored) {
              const saved = JSON.parse(stored);
              setCandidates(candidateSchema.array().parse(saved.candidates));
              setActivities(
                Array.isArray(saved.activities) ? saved.activities : [],
              );
            } else setCandidates(sampleCandidates);
          } catch {
            setCandidates(sampleCandidates);
          }
        } else if (data.authenticated) await refresh();
        setSignedIn(data.authenticated);
        setConfigured(data.configured);
        setMode(data.mode);
        setReady(true);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, []);
  useEffect(() => {
    if (mode === "demo" && ready)
      try {
        localStorage.setItem(
          "rdfs-demo-v1",
          JSON.stringify({ candidates, activities }),
        );
      } catch {
        setError(
          "Unable to save in this browser. Export your records before closing.",
        );
      }
  }, [candidates, activities, mode, ready]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const post = async (body: unknown) => {
    const payload = JSON.stringify(body);
    if (new TextEncoder().encode(payload).length > 3_500_000)
      throw new Error("Please split this import into smaller files.");
    const res = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    await refresh();
  };
  const record = (
    kind: Activity["kind"],
    title: string,
    extra: Partial<Activity> = {},
  ) =>
    setActivities((prev) =>
      [
        {
          id: crypto.randomUUID(),
          kind,
          title,
          date: new Date().toISOString(),
          added: 0,
          updated: 0,
          skipped: 0,
          errors: [],
          ...extra,
        },
        ...prev,
      ].slice(0, 250),
    );
  const save = async (candidate: Candidate) =>
    run(async () => {
      const result = candidateSchema.safeParse({
        ...candidate,
        updatedAt: new Date().toISOString(),
      });
      if (!result.success)
        throw new Error(
          result.error.issues
            .map((i) => `${String(i.path[0])}: ${i.message}`)
            .join("; "),
        );
      if (mode === "live") await post({ type: "save", candidate: result.data });
      else {
        setCandidates((prev) => [
          ...prev.filter((c) => c.id !== candidate.id),
          result.data,
        ]);
        record("Update", `${candidate.firstName} ${candidate.lastName} saved`, {
          updated: 1,
        });
      }
      setNotice("Candidate saved.");
    });
  const remove = async (candidate: Candidate) =>
    run(async () => {
      if (mode === "live") await post({ type: "delete", id: candidate.id });
      else {
        setCandidates((prev) => prev.filter((c) => c.id !== candidate.id));
        record(
          "Delete",
          `${candidate.firstName} ${candidate.lastName} deleted`,
        );
      }
      setNotice("Candidate deleted.");
    });
  const logFilter = async (filters: Filters, count: number) =>
    run(async () => {
      if (mode === "live")
        await post({ type: "filter", criteria: summarize(filters), count });
      else
        record("Filter", "Filters applied", {
          criteria: summarize(filters),
          count,
        });
    });
  const importRows = async (rows: Record<string, string>[], title: string) =>
    run(async () => {
      if (mode === "live") await post({ type: "import", rows, title });
      else {
        const proposed = reviewImport(rows, candidates);
        const map = new Map(candidates.map((c) => [c.id, c]));
        proposed
          .filter((p) => p.action === "Add" || p.action === "Update")
          .forEach((p) => map.set(p.candidate!.id, p.candidate!));
        setCandidates([...map.values()]);
        record("Import", title, {
          added: proposed.filter((p) => p.action === "Add").length,
          updated: proposed.filter((p) => p.action === "Update").length,
          skipped: proposed.filter((p) => !["Add", "Update"].includes(p.action))
            .length,
          errors: proposed.flatMap((p) =>
            p.errors.map((e) => `Row ${p.row}: ${e}`),
          ),
        });
      }
      setNotice("Import complete.");
    });
  const login = async (email: string, password: string) =>
    run(async () => {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await refresh();
      setSignedIn(true);
    });
  const logout = async () =>
    run(async () => {
      const res = await fetch("/api/session", { method: "DELETE" });
      if (!res.ok) throw new Error("Unable to sign out. Try again.");
      setSignedIn(false);
      setCandidates([]);
      setActivities([]);
    });
  return {
    candidates,
    mode,
    signedIn,
    configured,
    busy,
    error,
    setError,
    notice,
    setNotice,
    run,
    save,
    remove,
    logFilter,
    importRows,
    login,
    logout,
  };
}
