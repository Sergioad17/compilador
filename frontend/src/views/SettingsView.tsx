import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AIConnectionStatus, Preferences } from "../models/ide";
import { checkOllama, checkingOllama, isLocalOllama, LOCAL_OLLAMA_URL } from "../controllers/useOllamaConnection";
import { ServerConnectionAnimation } from "./OllamaConnectionView";

type Endpoint = Pick<Preferences, "url" | "model">;

function connectionUrl(value: string, remote: boolean) {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || isLocalOllama(url.href) === remote) {
      return null;
    }
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function SettingsView(props: {
  value: Preferences;
  update: (value: Preferences) => void;
  connectionStatus: AIConnectionStatus;
  initialServer: boolean;
  connect: (endpoint: Endpoint, status: AIConnectionStatus) => void;
  close: () => void;
}) {
  const [remote, setRemote] = useState(props.initialServer || !isLocalOllama(props.value.url));
  const [remoteUrl, setRemoteUrl] = useState(isLocalOllama(props.value.url) ? "" : props.value.url);
  const [localUrl, setLocalUrl] = useState(isLocalOllama(props.value.url) ? props.value.url : LOCAL_OLLAMA_URL);
  const [model, setModel] = useState(props.value.model);
  const [result, setResult] = useState<AIConnectionStatus>();
  const attempt = useRef(0);
  useEffect(() => () => { attempt.current++; }, []);
  const checking = result?.kind === "checking";
  const url = remote ? remoteUrl : localUrl;
  const matchesActive = url === props.value.url && model === props.value.model;
  const connectionStatus = result ?? (matchesActive ? props.connectionStatus : undefined);

  async function connect() {
    const target = connectionUrl(url, remote);
    if (!target) {
      setResult({
        kind: "offline",
        text: "URL de Ollama inválida",
        detail: remote
          ? "Escribe la dirección HTTP o HTTPS del servidor, por ejemplo la URL privada de Tailscale."
          : `Escribe una dirección local, por ejemplo ${LOCAL_OLLAMA_URL}.`,
      });
      return;
    }
    const endpoint = { url: target, model: model.trim() };
    const request = ++attempt.current;
    setResult(checkingOllama(endpoint.url));
    const status = await checkOllama(endpoint);
    if (request !== attempt.current) return;
    setResult(status);
    if (status.kind === "ready" || status.kind === "remote") props.connect(endpoint, status);
  }

  return (
    <div className="modal-backdrop" onClick={props.close}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Configuracion"
        className="settings-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2>Configuracion</h2>
          <button title="Cerrar configuracion" onClick={props.close}>
            <X size={18} />
          </button>
        </header>
        <label>
          Tema
          <select
            value={props.value.theme}
            onChange={(event) =>
              props.update({
                ...props.value,
                theme: event.target.value as Preferences["theme"],
              })
            }
          >
            <option>Default</option>
            <option>Morado</option>
          </select>
        </label>
        <label>
          Tamano de fuente
          <input
            type="number"
            min={10}
            max={28}
            value={props.value.fontSize}
            onChange={(event) =>
              props.update({
                ...props.value,
                fontSize: Math.max(
                  10,
                  Math.min(28, Number(event.target.value)),
                ),
              })
            }
          />
        </label>
        <fieldset className="connection-fields">
          <legend>Conexión del asistente</legend>
          <form onSubmit={(event) => { event.preventDefault(); void connect(); }}>
            <label>
              Tipo de conexión
              <select
                value={remote ? "remote" : "local"}
                disabled={checking}
                onChange={(event) => { setRemote(event.target.value === "remote"); setResult(undefined); }}
              >
                <option value="local">Ollama local</option>
                <option value="remote">Servidor remoto</option>
              </select>
            </label>
            <label>
              {remote ? "URL del servidor" : "URL de Ollama local"}
              <input
                autoFocus={props.initialServer}
                type="url"
                placeholder={remote ? "http://equipo.red.ts.net:11434" : LOCAL_OLLAMA_URL}
                value={url}
                required
                disabled={checking}
                onChange={(event) => {
                  (remote ? setRemoteUrl : setLocalUrl)(event.target.value);
                  setResult(undefined);
                }}
              />
            </label>
            <label>
              Modelo de Ollama
              <input
                value={model}
                required
                disabled={checking}
                onChange={(event) => { setModel(event.target.value); setResult(undefined); }}
              />
            </label>
            {checking && remote && <ServerConnectionAnimation />}
            <div role="status">
              {connectionStatus && (
                <div className={`connection-result ai-${connectionStatus.kind}`}>
                  <span className="ai-status-dot" aria-hidden="true" />
                  <div><strong>{connectionStatus.text}</strong><p>{connectionStatus.detail}</p></div>
                </div>
              )}
            </div>
            <button type="submit" className="connection-primary" disabled={checking || !model.trim()}>
              Probar y conectar
            </button>
          </form>
        </fieldset>
      </section>
    </div>
  );
}
