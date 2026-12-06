import { Laptop, Server } from "lucide-react";
import type { AIConnectionStatus } from "../models/ide";

export function ServerConnectionAnimation() {
  return (
    <div className="server-transfer" aria-hidden="true">
      <span className="server-transfer-device"><Laptop size={24} /></span>
      <span className="server-transfer-link">
        <span className="server-transfer-packet" />
        <span className="server-transfer-packet returning" />
      </span>
      <span className="server-transfer-device"><Server size={24} /></span>
    </div>
  );
}

export function OllamaStartupView({ status, checking, remote, useLocal, configureServer, dismiss }: {
  status: AIConnectionStatus;
  checking: boolean;
  remote: boolean;
  useLocal: () => void;
  configureServer: () => void;
  dismiss: () => void;
}) {
  return (
    <div className="modal-backdrop">
      <section className="settings-modal ollama-startup" role="dialog" aria-modal="true" aria-labelledby="ollama-startup-title">
        <h2 id="ollama-startup-title">{checking ? status.text : "¿Quieres usar Ollama localmente?"}</h2>
        {checking && remote && <ServerConnectionAnimation />}
        <p role="status">{status.detail}</p>
        <div className="connection-actions">
          {!checking && (
            <>
              <button type="button" className="connection-primary" onClick={useLocal} autoFocus>Usar Ollama local</button>
              <button type="button" onClick={configureServer}>Configurar servidor</button>
            </>
          )}
          <button type="button" className="connection-dismiss" onClick={dismiss}>Continuar sin IA</button>
        </div>
      </section>
    </div>
  );
}
