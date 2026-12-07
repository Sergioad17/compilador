import { useRef, useState } from "react";
import type { ChatAttachment, ChatMessage, ChatSnippet, Preferences } from "../models/ide";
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

type HistoryMessage = Pick<ChatMessage, "role" | "text">;
const MAX_HISTORY_MESSAGES = 16;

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

  const asksForExample = /\b(?:un|otro|algun) ejemplo\b/.test(lower);
  const referencesPriorTopic = /\b(?:de|sobre) (?:eso|ello|esto|lo anterior)\b/.test(lower);
  if (asksForExample && referencesPriorTopic) return "chat";

  const asksForExplanation =
    /\b(explica|explicame|explicar|explique|expliques|explicacion|describe|describeme|dime)\b/.test(lower) ||
    /\b(que es|que hace|para que sirve|como funciona|que significa|que sucede|que pasa)\b/.test(lower) ||
    /\b(ayudame a entender|quiero entender|necesito entender)\b/.test(lower);
  if (asksForExplanation) return "chat";

  const asksForCorrection =
    /\b(arregla|corrige|modifica|repara|refactoriza|reescribe|reestructura)\b/.test(lower) ||
    (/^\s*(?:(?:puedes|por favor)\s+)?(?:estructura|organiza|formatea)\b/.test(lower) &&
      /\b(codigo|archivo|script)\b/.test(lower));
  if (asksForCorrection) return "corregir";

  const asksForGeneration =
    /\b(crea|crear|genera|generar|haz|has|realiza|implementa|desarrolla|hagas|agrega|anade)\b/.test(lower) ||
    (/\b(quiero|necesito|escribe|escribas)\b/.test(lower) &&
      /\b(programa|pantalla|interfaz|codigo|python|funcion|menu|script|aplicacion)\b/.test(lower));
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
  openSnippets: (snippets: ChatSnippet[]) => void;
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
  const history = useRef<HistoryMessage[]>([]);
  const requestId = useRef(0);
  const nativeId = useRef<string>();
  const add = (role: ChatMessage["role"], text: string, attachments?: string[]) =>
    setMessages((items) => [...items, { role, text, attachments }]);
  function addReply(message: string, reply: string, snippets: ChatSnippet[] = []) {
    add("assistant", reply);
    if (reply.startsWith("Error de API:") || reply.startsWith("Error local:")) return;
    history.current = history.current.concat(
      { role: "user", text: message },
      {
        role: "assistant",
        text: [reply, ...snippets.map((snippet) => `${snippet.name}\n${snippet.source}`)].join("\n\n"),
      },
    ).slice(-MAX_HISTORY_MESSAGES);
  }
  function cancel(reportError: boolean) {
    const token = ++requestId.current;
    const pending = nativeId.current;
    nativeId.current = undefined;
    if (pending)
      void backend.cancelChat(pending).catch((error) => {
        if (reportError && token === requestId.current) add("assistant", String(error));
      });
    setBusy(false);
  }
  function clear() {
    cancel(false);
    history.current = [];
    setMessages([]);
  }
  async function send(message: string, attachments: ChatAttachment[] = []) {
    if (busy || !message.trim()) return;
    if (message.trim().toLowerCase() === "/limpiar") {
      clear();
      return;
    }
    add("user", message, attachments.map((item) => item.name));
    const token = ++requestId.current;
    setBusy(true);
    try {
      const local = attachments.length ? null : await options.local(message);
      if (token !== requestId.current) return;
      if (local !== null) {
        addReply(message, local);
        return;
      }
      const mode = classifyChatMode(message, attachments);
      nativeId.current = crypto.randomUUID();
      const result = await backend.chat(
        {
          message,
          source: options.source,
          mode,
          history: history.current,
          settings: {
            url: options.preferences.url,
            model: options.preferences.model,
          },
          attachments,
        },
        nativeId.current,
      );
      if (token !== requestId.current) return;
      if (result.code) {
        const applied = await options.apply(result.code, options.documentId, options.source);
        if (token !== requestId.current) return;
        if (!applied) {
          options.openSnippets([{ name: "generado.py", source: result.code }]);
          addReply(message, "Abrí el código generado en una pestaña nueva para conservar tu edición.");
          return;
        }
      }
      if (result.snippets?.length) options.openSnippets(result.snippets);
      addReply(message, result.text, result.snippets);
    } catch (error) {
      if (token === requestId.current) add("assistant", String(error));
    } finally {
      if (token === requestId.current) {
        nativeId.current = undefined;
        setBusy(false);
      }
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
    clear,
    stop: () => cancel(true),
  };
}
