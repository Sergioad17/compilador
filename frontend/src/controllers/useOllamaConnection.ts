import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import type { AIConnectionStatus, Preferences } from "../models/ide";
import { backend } from "../services/backend";

export const LOCAL_OLLAMA_URL = "http://localhost:11434";
const PREFS_KEY = "miezee.preferences";
const defaults: Preferences = {
  theme: "Default",
  fontSize: 14,
  url: LOCAL_OLLAMA_URL,
  model: "qwen3:14b",
};

type Endpoint = Pick<Preferences, "url" | "model">;

function readPreferences() {
  try {
    const saved = localStorage.getItem(PREFS_KEY);
    return { value: { ...defaults, ...JSON.parse(saved || "{}") } as Preferences, saved: Boolean(saved) };
  } catch {
    return { value: defaults, saved: false };
  }
}

export function isLocalOllama(url: string) {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(host);
  } catch {
    return false;
  }
}

export function checkingOllama(url: string): AIConnectionStatus {
  return isLocalOllama(url)
    ? { kind: "checking", text: "Buscando Ollama local…", detail: "Comprobando el servicio y el modelo en este equipo." }
    : { kind: "checking", text: "Conectando al servidor…", detail: "Comprobando que el servidor responda y tenga el modelo indicado." };
}

export async function checkOllama({ url, model }: Endpoint): Promise<AIConnectionStatus> {
  const local = isLocalOllama(url);
  try {
    const result = await backend.status(url, model);
    if (result.available) {
      return {
        kind: local ? "ready" : "remote",
        text: local ? "Corre localmente" : "Conexión a servidor establecida",
        detail: `${local ? "Ollama local" : "El servidor"} responde y tiene disponible el modelo ${model}.`,
      };
    }
    if (result.text === "Modelo no instalado") {
      return {
        kind: "missing",
        text: "Modelo no instalado",
        detail: `${local ? "Ollama local" : "El servidor"} responde, pero no tiene el modelo ${model}.`,
      };
    }
  } catch {
    // A failed bridge request has the same effect as an unreachable endpoint.
  }
  return {
    kind: "offline",
    text: "Ollama no disponible",
    detail: local
      ? "Abre Ollama en este equipo y comprueba la conexión de nuevo."
      : "No se pudo contactar con el servidor. Revisa la URL y el acceso a su red privada.",
  };
}

const webStatus: AIConnectionStatus = {
  kind: "disconnected",
  text: "Vista web · backend desconectado",
  detail: "Abre Miezee como aplicación de escritorio para conectar Ollama.",
};

export function useOllamaConnection() {
  const [initial] = useState(readPreferences);
  const [preferences, setPreferences] = useState(initial.value);
  const [initialized, setInitialized] = useState(initial.saved || !isTauri());
  const [status, setStatus] = useState(() => isTauri() ? checkingOllama(initial.value.url) : webStatus);
  const [startup, setStartup] = useState<"checking" | "choice" | null>(null);
  const probe = useRef(0);
  const startupDismissed = useRef(false);

  function dismissStartup() {
    startupDismissed.current = true;
    setStartup(null);
  }

  useEffect(() => {
    if (!initialized) return;
    localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
  }, [initialized, preferences]);

  function configure(endpoint: Endpoint, verified: AIConnectionStatus) {
    probe.current++;
    setPreferences((value) => ({ ...value, ...endpoint }));
    setStatus(verified);
    setInitialized(true);
    setStartup(null);
  }

  useEffect(() => {
    if (!isTauri()) return;
    const request = ++probe.current;
    void (async () => {
      const endpoint = initial.saved
        ? { url: initial.value.url, model: initial.value.model }
        : await backend.settings().catch(() => ({ url: defaults.url, model: defaults.model }));
      if (request !== probe.current) return;
      setPreferences((value) => ({ ...value, ...endpoint }));
      setInitialized(true);
      setStatus(checkingOllama(endpoint.url));
      if (!startupDismissed.current && !isLocalOllama(endpoint.url)) setStartup("checking");
      const result = await checkOllama(endpoint);
      if (request !== probe.current) return;
      setStatus(result);
      if (!startupDismissed.current) {
        setStartup(result.kind === "ready" || result.kind === "remote" ? null : "choice");
      }
    })();
    return () => { probe.current++; };
  }, [initial]);

  async function useLocal() {
    const endpoint = {
      url: isLocalOllama(preferences.url) ? preferences.url : LOCAL_OLLAMA_URL,
      model: preferences.model,
    };
    const request = ++probe.current;
    setStartup("checking");
    setStatus(checkingOllama(endpoint.url));
    setPreferences((value) => ({ ...value, ...endpoint }));
    const result = await checkOllama(endpoint);
    if (request !== probe.current) return;
    setStatus(result);
    if (!startupDismissed.current) setStartup(result.kind === "ready" ? null : "choice");
  }

  return { preferences, setPreferences, status, startup, dismissStartup, useLocal, configure };
}
