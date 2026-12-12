"use client";
import { useEffect, useState } from "react";
import {
  clientSchema,
  automationSchema,
  defaultAutomation,
  type Client,
  type AutomationSettings,
} from "@/lib/agency";
export function useAgency(
  mode: "loading" | "demo" | "live",
  signedIn: boolean,
) {
  const [clients, setClients] = useState<Client[]>([]),
    [settings, setSettings] = useState<AutomationSettings>(defaultAutomation),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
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
          const res = await fetch("/api/agency", { cache: "no-store" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);
          if (!cancelled) {
            setClients(data.clients);
            setSettings(automationSchema.parse(data.settings));
          }
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, signedIn]);
  const persist = async (
    body: unknown,
    nextClients: Client[],
    nextSettings: AutomationSettings,
  ) => {
    if (mode === "live") {
      const res = await fetch("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
    } else
      localStorage.setItem(
        "rdfs-agency-v1",
        JSON.stringify({ clients: nextClients, settings: nextSettings }),
      );
    setClients(nextClients);
    setSettings(nextSettings);
  };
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
    });
  const remove = async (client: Client) =>
    run(async () => {
      await persist(
        { type: "delete-client", id: client.id },
        clients.filter((c) => c.id !== client.id),
        settings,
      );
      setNotice("Client deleted.");
    });
  const saveSettings = async (next: AutomationSettings) =>
    run(async () => {
      await persist({ type: "settings", settings: next }, clients, next);
      setNotice("Settings saved.");
    });
  return {
    clients,
    settings,
    busy,
    loading,
    error,
    setError,
    notice,
    setNotice,
    save,
    remove,
    saveSettings,
  };
}
