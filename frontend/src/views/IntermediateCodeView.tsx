import Editor from "@monaco-editor/react";
import { GitCompareArrows } from "lucide-react";
import * as monaco from "monaco-editor";
import { useEffect, useRef } from "react";
import type { IntermediateCode } from "../models/ide";

const LANGUAGE_ID = "miezee-tac";

monaco.languages.register({ id: LANGUAGE_ID });
monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, {
  tokenizer: {
    root: [
      [/#.*$/, "comment"],
      [/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'/, "string"],
      [/\b(?:t\d+|L_\w+)\b/, "type.identifier"],
      [/\b[A-Z][A-Z0-9_]*\b/, "keyword"],
      [/-?\d+(?:\.\d+)?/, "number"],
      [/[(),]/, "delimiter"],
    ],
  },
});

function codeLines(instructions: IntermediateCode["instructions"]) {
  return instructions.map(({ op, arg1, arg2, result, line }) => {
    const tuple = `(${op}, ${arg1}, ${arg2}, ${result})`.replace(/\r\n?|\n/g, "\\n");
    return line > 0 ? `${tuple}  # Python ${line}` : tuple;
  }).join("\n");
}

const readOnlyOptions: monaco.editor.IEditorOptions = {
  automaticLayout: true,
  readOnly: true,
  domReadOnly: true,
  lineNumbersMinChars: 3,
  scrollBeyondLastLine: false,
  renderLineHighlight: "none",
  minimap: { enabled: false },
  folding: false,
  padding: { top: 8, bottom: 8 },
};

function TacDiff({ original, modified, fontSize }: { original: string; modified: string; fontSize: number }) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const before = monaco.editor.createModel("", LANGUAGE_ID);
    const after = monaco.editor.createModel("", LANGUAGE_ID);
    const diff = monaco.editor.createDiffEditor(container.current, {
      ...readOnlyOptions,
      theme: "vs-dark",
      originalEditable: false,
      originalAriaLabel: "TAC original",
      modifiedAriaLabel: "TAC optimizado",
      renderSideBySideInlineBreakpoint: 700,
      renderMarginRevertIcon: false,
      renderOverviewRuler: false,
    });
    widget.current = diff;
    diff.setModel({ original: before, modified: after });

    return () => {
      widget.current = null;
      diff.dispose();
      before.dispose();
      after.dispose();
    };
  }, []);

  useEffect(() => {
    const models = widget.current?.getModel();
    models?.original.setValue(original);
    models?.modified.setValue(modified);
  }, [original, modified]);

  useEffect(() => {
    widget.current?.updateOptions({ fontSize });
  }, [fontSize]);

  return <div className="intermediate-diff" ref={container} />;
}

export function IntermediateCodeView({ result, fontSize }: {
  result: IntermediateCode | null;
  fontSize: number;
}) {
  if (!result) {
    return <p className="intermediate-message">Genera el código intermedio con F10.</p>;
  }
  if (!result.ok) {
    return <p className="intermediate-message notice" role="alert">{result.text}</p>;
  }

  const { optimization } = result;
  const original = codeLines(result.instructions);

  return (
    <section className="intermediate-view" aria-label="Código intermedio de solo lectura">
      <header className="intermediate-header">
        <strong><GitCompareArrows size={15} aria-hidden="true" /> {optimization ? "Comparación TAC" : "TAC original"}</strong>
        {optimization && (
          <>
            <span className="intermediate-removed"><span aria-hidden="true">−</span> Original</span>
            <span className="intermediate-added"><span aria-hidden="true">+</span> Optimizado</span>
            <span className="intermediate-count">
              {optimization.foldedCount === 0
                ? "Sin cambios"
                : `${optimization.foldedCount} ${optimization.foldedCount === 1 ? "operación simplificada" : "operaciones simplificadas"}`}
            </span>
          </>
        )}
      </header>
      {optimization ? (
        <TacDiff original={original} modified={codeLines(optimization.instructions)} fontSize={fontSize} />
      ) : (
        <div className="intermediate-diff">
          <Editor language={LANGUAGE_ID} theme="vs-dark" value={original} options={{ ...readOnlyOptions, fontSize }} />
        </div>
      )}
    </section>
  );
}
