import { useRef, useState } from "react";
import type { ChatAttachment, ChatMessage, Preferences } from "../models/ide";
import { backend } from "../services/backend";

export const chatCommands = [
  "/ayuda",
  "/tipos",
  "/reglas",
  "/analizar",
  "/errores",
  "/tabla",
  "/explicar",
  "/corregir",
  "/GenerarPantalla",
  "/GenerarFuncion",
  "/ArreglarPantalla",
  "/AjustarPantalla",
  "/limpiar",
  "/estado",
];

type ChatMode =
  | "chat"
  | "ajustar_pantalla"
  | "pantalla"
  | "funcion"
  | "corregir"
  | "programa";

function normalizedIntent(message: string) {
  return message
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function classifyChatMode(
  message: string,
  attachments: ChatAttachment[] = [],
): ChatMode {
  const lower = normalizedIntent(message);
  if (/^\s*\/explicar\b/.test(lower)) return "chat";
  if (/\/ajustarpantalla\b/.test(lower)) return "ajustar_pantalla";
  if (/\/generarpantalla\b/.test(lower)) return "pantalla";
  if (/\/generarfuncion\b/.test(lower)) return "funcion";
  if (/\/arreglarpantalla\b|\/corregir\b/.test(lower)) return "corregir";

  const asksForExplanation =
    /\b(explica|explicame|explicar|explique|expliques|explicacion|describe|describeme|dime)\b/.test(lower) ||
    /\b(que hace|para que sirve|como funciona|que significa|que sucede|que pasa)\b/.test(lower) ||
    /\b(ayudame a entender|quiero entender|necesito entender)\b/.test(lower);
  if (asksForExplanation) return "chat";

  const asksForCorrection =
    /\b(arregla|corrige|modifica|repara|refactoriza|reescribe)\b/.test(lower);
  if (asksForCorrection) return "corregir";

  const asksForGeneration =
    /\b(crea|crear|genera|generar|haz|has|realiza|implementa|desarrolla|hagas|agrega|anade)\b/.test(lower) ||
    (/\b(quiero|necesito)\b/.test(lower) &&
      /\b(programa|pantalla|interfaz|codigo|funcion|menu|script|aplicacion)\b/.test(lower));
  if (asksForGeneration)
    return /\b(pantalla|interfaz|ventana|menu)\b/.test(lower)
      ? "pantalla"
      : "programa";

  if (attachments.some((item) => item.selectionContext)) return "chat";
  return "chat";
}

export function useChatController(options: {
  source: string;
  documentId: string;
  preferences: Preferences;
  apply: (code: string, id: string, original: string) => Promise<boolean>;
  local: (command: string) => Promise<string | null>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Bienvenido a Miezee IDE. Puedes pedirme que cree programas en Miezee, interfaces, menús, archivos o bases de datos. El asistente está preparado para trabajar con tu modelo local de Ollama.",
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const requestId = useRef(0);
  const nativeId = useRef<string>();
  const add = (role: ChatMessage["role"], text: string, attachments?: string[]) =>
    setMessages((items) => [...items, { role, text, attachments }]);
  async function send(message: string, attachments: ChatAttachment[] = []) {
    if (busy || !message.trim()) return;
    if (message.toLowerCase() === "/limpiar") {
      setMessages([]);
      return;
    }
    add("user", message, attachments.map((item) => item.name));
    const token = ++requestId.current;
    setBusy(true);
    try {
      const local = attachments.length ? null : await options.local(message);
      if (token !== requestId.current) return;
      if (local !== null) {
        add("assistant", local);
        return;
      }
      const mode = classifyChatMode(message, attachments);
      nativeId.current = crypto.randomUUID();
      const result = await backend.chat(
        {
          message,
          source: options.source,
          mode,
          settings: {
            url: options.preferences.url,
            model: options.preferences.model,
          },
          attachments,
        },
        nativeId.current,
      );
      if (token !== requestId.current) return;
      if (
        result.code &&
        !(await options.apply(result.code, options.documentId, options.source))
      ) {
        add(
          "assistant",
          "Se conservaron tus cambios del editor. La respuesta no se aplico.",
        );
        return;
      }
      add("assistant", result.text);
    } catch (error) {
      if (token === requestId.current) add("assistant", String(error));
    } finally {
      if (token === requestId.current) setBusy(false);
    }
  }
  function addAttachments(items: ChatAttachment[]) {
    setAttachments((current) => {
      const unique = [...current];
      for (const item of items) {
        if (!unique.some((existing) => existing.id === item.id)) unique.push(item);
      }
      return unique.slice(0, 5);
    });
  }
  return {
    messages,
    busy,
    attachments,
    send,
    attachFiles: (paths?: string[]) => backend.attachChatFiles(paths),
    addAttachments,
    removeAttachment: (id: string) =>
      setAttachments((items) => items.filter((item) => item.id !== id)),
    clearAttachments: () => setAttachments([]),
    clear: () => setMessages([]),
    stop: () => {
      requestId.current++;
      if (nativeId.current)
        void backend
          .cancelChat(nativeId.current)
          .catch((error) => add("assistant", String(error)));
      setBusy(false);
    },
  };
}
