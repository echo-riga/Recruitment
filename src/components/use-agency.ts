"use client";
import { useEffect, useState } from "react";
import {
  clientSchema,
  automationSchema,
  defaultAutomation,
  reviewClientImport,
  type Client,
  type AutomationSettings,
  type EmailApplication,
} from "@/lib/agency";
import { requestJson } from "@/lib/request";
export function useAgency(
  mode: "loading" | "demo" | "live",
  signedIn: boolean,
) {
  const [clients, setClients] = useState<Client[]>([]),
    [facebookConfigured, setFacebookConfigured] = useState(false),
    [gmailConfigured, setGmailConfigured] = useState(false),
    [gmailEmail, setGmailEmail] = useState<string | null>(null),
    [emailApplications, setEmailApplications] = useState<EmailApplication[]>([]),
    [settings, setSettings] = useState<AutomationSettings>(defaultAutomation),
    [busy, setBusy] = useState(false),
    [busyLabel, setBusyLabel] = useState(""),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [reloadKey, setReloadKey] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFacebookConfigured(false);
    setGmailConfigured(false);
    setGmailEmail(null);
    setEmailApplications([]);
    setLoadFailed(false);
    setError("");
    if (mode === "loading" || (mode === "live" && !signedIn)) {
      setClients([]);
      setSettings(defaultAutomation);
      return;
    }
    (async () => {
      try {
        if (mode === "demo") {
          const saved = localStorage.getItem("rdfs-agency-v1");
          let records: Client[] = [];
          let preferences = defaultAutomation;
          if (saved) {
            try {
              const data = JSON.parse(saved);
              records = clientSchema.array().parse(data.clients);
              preferences = automationSchema.parse(data.settings);
            } catch {
              throw new Error(
                "Unable to read saved client records in this browser.",
              );
            }
          }
          if (!cancelled) {
            setClients(records);
            setSettings(preferences);
          }
        } else {
          const data = await requestJson<{
            clients: Client[];
            settings: AutomationSettings;
            facebookConfigured?: boolean;
            gmailConfigured?: boolean;
            gmailEmail?: string | null;
            emailApplications?: EmailApplication[];
          }>("/api/agency", { cache: "no-store" });
          if (!cancelled) {
            setClients(data.clients);
            setFacebookConfigured(data.facebookConfigured === true);
            setGmailConfigured(data.gmailConfigured === true);
            setGmailEmail(data.gmailEmail ?? null);
            setEmailApplications(data.emailApplications ?? []);
            setSettings(automationSchema.parse(data.settings));
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, signedIn, reloadKey]);
  useEffect(() => {
    // Vercel runs the production cron. In local development, keep the same
    // five-minute inbox screening active while the signed-in app is open.
    if (
      process.env.NODE_ENV !== "development" ||
      mode !== "live" ||
      !signedIn ||
      loading ||
      !settings.enabled ||
      !settings.gmail ||
      !gmailEmail
    ) return;

    let active = true;
    let running = false;
    const checkInbox = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      try {
        await requestJson<{ processed: number; added: number }>(
          "/api/gmail/sync",
          { method: "POST" },
        );
        const fresh = await requestJson<{
          emailApplications: EmailApplication[];
          gmailEmail: string | null;
        }>("/api/agency", { cache: "no-store" });
        if (active) {
          setEmailApplications(fresh.emailApplications);
          setGmailEmail(fresh.gmailEmail);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        running = false;
      }
    };
    void checkInbox();
    const timer = window.setInterval(() => void checkInbox(), 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [mode, signedIn, loading, settings.enabled, settings.gmail, gmailEmail]);
  const persist = async (
    body: unknown,
    nextClients: Client[],
    nextSettings: AutomationSettings,
  ) => {
    if (mode === "live") {
      await requestJson("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } else
      localStorage.setItem(
        "rdfs-agency-v1",
        JSON.stringify({ clients: nextClients, settings: nextSettings }),
      );
    setClients(nextClients);
    setSettings(nextSettings);
  };
  const run = async (fn: () => Promise<void>, label: string) => {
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
  const save = async (client: Client) =>
    run(async () => {
      const parsed = clientSchema.parse({
        ...client,
        updatedAt: new Date().toISOString(),
      });
      await persist(
        { type: "save-client", client: parsed },
        [...clients.filter((c) => c.id !== client.id), parsed],
        settings,
      );
      setNotice("Client saved.");
    }, "Saving client…");
  const remove = async (client: Client) =>
    run(async () => {
      await persist(
        { type: "delete-client", id: client.id },
        clients.filter((c) => c.id !== client.id),
        settings,
      );
      setNotice("Client deleted.");
    }, "Deleting client…");
  const importClients = async (rows: Record<string, string>[]) =>
    run(async () => {
      if (mode === "live") {
        const result = await requestJson<{
          clients: Client[];
          added: number;
          updated: number;
          skipped: number;
        }>("/api/agency", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "import-clients", rows }),
        });
        setClients(clientSchema.array().parse(result.clients));
        setNotice(
          `Import complete: ${result.added} added, ${result.updated} updated, ${result.skipped} skipped.`,
        );
      } else {
        const review = reviewClientImport(rows, clients);
        const next = new Map(clients.map((client) => [client.id, client]));
        for (const item of review)
          if (
            (item.action === "Add" || item.action === "Update") &&
            item.client
          )
            next.set(item.client.id, item.client);
        await persist({}, [...next.values()], settings);
        setNotice(
          `Import complete: ${review.filter((p) => p.action === "Add").length} added, ${review.filter((p) => p.action === "Update").length} updated, ${review.filter((p) => p.action !== "Add" && p.action !== "Update").length} skipped.`,
        );
      }
    }, "Importing clients…");
  const saveSettings = async (next: AutomationSettings) =>
    run(async () => {
      await persist({ type: "settings", settings: next }, clients, next);
      setNotice("Settings saved.");
    }, "Saving settings…");
  const syncGmail = async () => {
    let addedCandidates = false;
    const ok = await run(async () => {
      const result = await requestJson<{ processed: number; added: number }>(
        "/api/gmail/sync",
        { method: "POST" },
      );
      const fresh = await requestJson<{
        emailApplications: EmailApplication[];
        gmailEmail: string | null;
      }>("/api/agency", { cache: "no-store" });
      setEmailApplications(fresh.emailApplications);
      setGmailEmail(fresh.gmailEmail);
      addedCandidates = result.added > 0;
      setNotice(`Inbox checked: ${result.processed} new emails reviewed, ${result.added} added as candidates.`);
    }, "Checking Gmail…");
    return ok && addedCandidates;
  };
  const emailAction = async (
    id: string,
    action: "approve-email" | "mark-spam" | "restore-email",
  ) => {
    let added = false;
    const ok = await run(async () => {
      const body = action === "mark-spam"
        ? { type: "mark-email", id, status: "spam" }
        : action === "restore-email"
          ? { type: "mark-email", id, status: "review" }
          : { type: "approve-email", id };
      await requestJson("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const fresh = await requestJson<{ emailApplications: EmailApplication[] }>("/api/agency", { cache: "no-store" });
      setEmailApplications(fresh.emailApplications);
      added = action === "approve-email";
      setNotice(added ? "Email application added to Candidates." : action === "mark-spam" ? "Email marked as spam." : "Email returned to review.");
    }, action === "approve-email" ? "Adding candidate…" : "Updating email…");
    return ok && added;
  };
  const disconnectGmail = async () =>
    run(async () => {
      await requestJson("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "disconnect-gmail" }),
      });
      setGmailEmail(null);
      setSettings({ ...settings, gmail: false });
      setNotice("Gmail disconnected.");
    }, "Disconnecting Gmail…");
  return {
    facebookConfigured,
    gmailConfigured,
    gmailEmail,
    emailApplications,
    clients,
    settings,
    busy,
    busyLabel,
    loading,
    loadFailed,
    retry: () => setReloadKey((value) => value + 1),
    error,
    setError,
    notice,
    setNotice,
    save,
    remove,
    run,
    importClients,
    saveSettings,
    syncGmail,
    emailAction,
    disconnectGmail,
  };
}
