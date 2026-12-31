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
import { requestJson, updateRecordNotes } from "@/lib/request";
import {
  resumeTypes,
  maxResumeBytes,
  resumeExtension,
  type ResumeType,
} from "@/lib/resume";
export function useRecruitment() {
  const [candidates, setCandidates] = useState<Candidate[]>([]),
    [resumes, setResumes] = useState<Record<string, ResumeType>>({}),
    [storageReady, setStorageReady] = useState(false),
    [activities, setActivities] = useState<Activity[]>([]),
    [mode, setMode] = useState<"loading" | "demo" | "live">("loading"),
    [signedIn, setSignedIn] = useState(false),
    [configured, setConfigured] = useState(true),
    [remaining, setRemaining] = useState(0),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [busyLabel, setBusyLabel] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const refresh = async () => {
    const data = await requestJson<{
      candidates: Candidate[];
      activities: Activity[];
      resumes?: Record<string, ResumeType>;
      storageReady?: boolean;
    }>("/api/data", { cache: "no-store" });
    setCandidates(data.candidates);
    setResumes(data.resumes ?? {});
    setStorageReady(!!data.storageReady);
    setActivities(data.activities);
  };
  useEffect(() => {
    (async () => {
      try {
        const data = await requestJson<{
          mode: "demo" | "live";
          authenticated: boolean;
          configured: boolean;
          remaining: number;
        }>("/api/session", { cache: "no-store" });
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
        setRemaining(data.remaining);
        setConfigured(data.configured);
        setMode(data.mode);
        setReady(true);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, []);
  useEffect(() => {
    if (!signedIn || !remaining) return;
    const timer = window.setTimeout(
      () => window.location.reload(),
      remaining * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [signedIn, remaining]);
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
  const run = async (fn: () => Promise<void>, label = "Working…") => {
    setBusy(true);
    setBusyLabel(label);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };
  const post = async (body: unknown) => {
    const payload = JSON.stringify(body);
    if (new TextEncoder().encode(payload).length > 3_500_000)
      throw new Error("Please split this import into smaller files.");
    await requestJson("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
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
    }, "Saving candidate…");
  const saveNotes = async (row: Candidate, notes: string) => {
    if (mode === "demo") return save({ ...row, notes });
    return run(async () => {
      const saved = candidateSchema.parse(
        await updateRecordNotes("recruit", row, notes),
      );
      setCandidates((prev) =>
        prev.map((item) =>
          item.id === saved.id ? { ...item, ...saved } : item,
        ),
      );
      setNotice("Notes saved.");
    }, "Saving notes...");
  };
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
    }, "Deleting candidate…");
  const logFilter = async (filters: Filters, count: number) =>
    run(async () => {
      if (mode === "live")
        await post({ type: "filter", criteria: summarize(filters), count });
      else
        record("Filter", "Filters applied", {
          criteria: summarize(filters),
          count,
        });
    }, "Applying filters…");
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
    }, "Importing records…");
  const login = async (email: string, password: string) =>
    run(async () => {
      const session = await requestJson<{ remaining: number }>("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      setBusyLabel("Loading your records…");
      await refresh();
      setRemaining(session.remaining);
      setSignedIn(true);
    }, "Signing in…");
  const changeResume = (id: string, file?: File) =>
    run(
      async () => {
        const url = "/api/resume?id=" + id;
        const send = <T>(body: unknown) =>
          requestJson<T>(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        if (file) {
          const extension = resumeExtension(file.name);
          if (!extension || !file.size || file.size > maxResumeBytes)
            throw new Error("Choose a PDF or DOCX file up to 5 MB.");
          const start = await send<{ url: string; ticket: string }>({
            action: "start",
            extension,
          });
          const mime = resumeTypes[extension];
          const result = await fetch(start.url, {
            method: "PUT",
            headers: {
              "Content-Type": mime,
              "x-content-type": mime,
              "x-vercel-blob-access": "private",
            },
            body: file,
            signal: AbortSignal.timeout(90000),
          });
          if (!result.ok) throw new Error("Upload failed. Please try again.");
          await send({ action: "finish", ticket: start.ticket, extension });
        } else await send({ action: "remove" });
        await refresh();
        setNotice(file ? "Résumé uploaded." : "Résumé removed.");
      },
      file ? "Uploading résumé…" : "Removing résumé…",
    );
  const logout = async () =>
    run(async () => {
      await requestJson("/api/session", { method: "DELETE" });
      setSignedIn(false);
      setCandidates([]);
      setResumes({});
      setStorageReady(false);
      setActivities([]);
    }, "Signing out…");
  return {
    refresh,
    resumes,
    storageReady,
    changeResume,
    candidates,
    mode,
    signedIn,
    configured,
    busy,
    busyLabel,
    error,
    setError,
    notice,
    setNotice,
    run,
    save,
    saveNotes,
    remove,
    logFilter,
    importRows,
    login,
    logout,
  };
}
