"use client";
import { useEffect, useState } from "react";
import {
  clientSchema,
  automationSchema,
  defaultAutomation,
  reviewClientImport,
  type Client,
  type AutomationSettings,
} from "@/lib/agency";
import { requestJson, updateRecordNotes } from "@/lib/request";
export function useAgency(
  mode: "loading" | "demo" | "live",
  signedIn: boolean,
) {
  const [clients, setClients] = useState<Client[]>([]),
    [inquiryConfigured, setInquiryConfigured] = useState(false),
    [facebookConfigured, setFacebookConfigured] = useState(false),
    [gmailConfigured, setGmailConfigured] = useState(false),
    [pollConfigured, setPollConfigured] = useState(false),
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
    setInquiryConfigured(false);
    setGmailConfigured(false);
    setPollConfigured(false);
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
            inquiryConfigured?: boolean;
            gmailConfigured?: boolean;
            pollConfigured?: boolean;
          }>("/api/agency", { cache: "no-store" });
          if (!cancelled) {
            setClients(clientSchema.array().parse(data.clients));
            setFacebookConfigured(data.facebookConfigured === true);
            setInquiryConfigured(data.inquiryConfigured === true);
            setGmailConfigured(data.gmailConfigured === true);
            setPollConfigured(data.pollConfigured === true);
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
  const saveNotes = async (row: Client, notes: string) => {
    if (mode === "demo") return save({ ...row, notes });
    return run(async () => {
      const saved = clientSchema.parse(
        await updateRecordNotes("client", row, notes),
      );
      setClients((prev) =>
        prev.map((item) =>
          item.id === saved.id ? { ...item, ...saved } : item,
        ),
      );
      setNotice("Notes saved.");
    }, "Saving notes...");
  };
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
  return {
    demo: mode === "demo",
    facebookConfigured,
    inquiryConfigured,
    gmailConfigured,
    pollConfigured,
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
    saveNotes,
    remove,
    run,
    importClients,
    saveSettings,
  };
}
