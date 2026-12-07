import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  FolderOpen,
  FileCode2,
  SearchCheck,
  Play,
  Languages,
  Binary,
  LayoutPanelTop,
  MessageSquare,
  Keyboard,
} from "lucide-react";
import logo from "../assets/miezee.png";

interface Step {
  target: string | null;
  title: string;
  description: string;
  icon: React.ReactNode;
  placement?: "top" | "bottom" | "left" | "right" | "center";
}

const steps: Step[] = [
  {
    target: null,
    placement: "center",
    icon: <img src={logo} alt="Miezee" width={46} height={46} />,
    title: "Bienvenido a Miezee",
    description:
      "Un IDE educativo para aprender Python con analisis lexico, sintactico, semantico, traduccion a pseudocodigo y asistente IA. Te mostramos un recorrido de 10 pasos por los lugares mas importantes. Puedes omitirlo cuando quieras.",
  },
  {
    target: '[data-tour="explorer"]',
    placement: "right",
    icon: <FolderOpen size={22} />,
    title: "Explorador de archivos",
    description:
      "Abre una carpeta y navega por tus archivos .py. Puedes crear archivos nuevos, abrir existentes o cambiar de proyecto desde aqui. Atajo: Ctrl+B para mostrar u ocultar.",
  },
  {
    target: '[data-tour="editor"]',
    placement: "bottom",
    icon: <FileCode2 size={22} />,
    title: "Editor de codigo",
    description:
      "Escribe Python con resaltado de sintaxis, marcadores de error en el margen y autocompletado. Los errores detectados por el analizador se subrayan en linea para que los corrijas al instante.",
  },
  {
    target: '[data-tour="analyze"]',
    placement: "bottom",
    icon: <SearchCheck size={22} />,
    title: "Analizar (F5)",
    description:
      "Ejecuta las fases del compilador sin correr tu programa: analisis lexico, sintactico y semantico. Detecta errores, importaciones inseguras y valida la tabla de simbolos.",
  },
  {
    target: '[data-tour="run"]',
    placement: "bottom",
    icon: <Play size={22} />,
    title: "Ejecutar (F6)",
    description:
      "Corre tu programa Python. Si detecta una interfaz grafica (tkinter, customtkinter o PySide6) la abre en una ventana aparte; los programas de consola usan el panel Consola de abajo.",
  },
  {
    target: '[data-tour="translate"]',
    placement: "bottom",
    icon: <Languages size={22} />,
    title: "Traducir (F9)",
    description:
      "Convierte tu codigo Python a pseudocodigo Miezee en espanol para entender su estructura. Muy util para aprender la logica detras de bucles, funciones y clases.",
  },
  {
    target: '[data-tour="intermediate"]',
    placement: "bottom",
    icon: <Binary size={22} />,
    title: "Codigo intermedio (F10)",
    description:
      "Genera codigo de tres direcciones (TAC) con optimizacion por plegado de constantes. Es la representacion que usan los compiladores antes de la generacion de codigo maquina.",
  },
  {
    target: '[data-tour="bottom-panel"]',
    placement: "top",
    icon: <LayoutPanelTop size={22} />,
    title: "Panel de resultados",
    description:
      "Aqui aparecen los resultados: problemas, tokens, arbol sintactico, tabla de simbolos, analisis semantico, traduccion, TAC, consola y vista previa. Usa Ctrl+J para ocultarlo.",
  },
  {
    target: '[data-tour="chat"]',
    placement: "left",
    icon: <MessageSquare size={22} />,
    title: "Asistente IA",
    description:
      "Chatea con un modelo local Qwen3 via Ollama. Puede explicar errores, generar codigo, analizar imagenes y documentos. Usa /ayuda para ver los comandos disponibles.",
  },
  {
    target: '[data-tour="statusbar"]',
    placement: "top",
    icon: <Keyboard size={22} />,
    title: "Barra de estado y atajos",
    description:
      "Consulta el archivo activo, la posicion del cursor y el estado de la IA. Pulsa Ctrl+Shift+P para abrir la Paleta de comandos y acceder a todas las acciones del IDE. Listo para programar.",
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PADDING = 8;
const CARD_WIDTH = 360;
const CARD_HEIGHT_ESTIMATE = 220;

export function WelcomeTour({ close }: { close: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [visible, setVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = steps[index];

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useLayoutEffect(() => {
    function measure() {
      if (!step.target) {
        setRect(null);
        return;
      }
      const element = document.querySelector(step.target) as HTMLElement | null;
      if (!element) {
        setRect(null);
        return;
      }
      const r = element.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    }
    measure();
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [index, step.target]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      } else if (event.key === "ArrowRight" || event.key === "Enter") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previous();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  function finish() {
    setVisible(false);
    setTimeout(close, 180);
  }

  function next() {
    if (index < steps.length - 1) setIndex(index + 1);
    else finish();
  }

  function previous() {
    if (index > 0) setIndex(index - 1);
  }

  const spotlight = rect && {
    top: rect.top - PADDING,
    left: rect.left - PADDING,
    width: rect.width + PADDING * 2,
    height: rect.height + PADDING * 2,
  };

  const cardPosition = computeCardPosition(rect, step.placement);

  const progress = ((index + 1) / steps.length) * 100;

  return (
    <div
      className={`tour-root ${visible ? "visible" : ""}`}
      role="dialog"
      aria-label="Tour de bienvenida"
      aria-modal="true"
    >
      <div className={`tour-overlay ${spotlight ? "transparent" : ""}`} />
      {spotlight && (
        <div
          className="tour-spotlight"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      )}
      <div
        ref={cardRef}
        className={`tour-card tour-card-${step.placement ?? "bottom"}`}
        style={cardPosition}
        key={index}
      >
        <div className="tour-card-header">
          <div className="tour-card-icon">{step.icon}</div>
          <div className="tour-card-counter">
            <span>
              {index + 1} / {steps.length}
            </span>
          </div>
          <button
            className="tour-card-close"
            onClick={finish}
            title="Omitir tour (Esc)"
            aria-label="Cerrar tour"
          >
            <X size={16} />
          </button>
        </div>
        <h2 className="tour-card-title">{step.title}</h2>
        <p className="tour-card-description">{step.description}</p>
        <div className="tour-progress">
          <div className="tour-progress-bar" style={{ width: `${progress}%` }} />
        </div>
        <div className="tour-card-actions">
          <button className="tour-skip" onClick={finish}>
            Omitir
          </button>
          <div className="tour-nav">
            <button
              className="tour-prev"
              onClick={previous}
              disabled={index === 0}
              aria-label="Paso anterior"
            >
              <ChevronLeft size={16} />
              Anterior
            </button>
            <button
              className="tour-next"
              onClick={next}
              aria-label={index === steps.length - 1 ? "Finalizar" : "Siguiente paso"}
            >
              {index === steps.length - 1 ? "Finalizar" : "Siguiente"}
              {index !== steps.length - 1 && <ChevronRight size={16} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function computeCardPosition(
  rect: Rect | null,
  placement: Step["placement"],
): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 18;
  if (!rect || placement === "center") {
    return {
      top: `calc(50% - ${CARD_HEIGHT_ESTIMATE / 2}px)`,
      left: `calc(50% - ${CARD_WIDTH / 2}px)`,
    };
  }
  let top = 0;
  let left = 0;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  switch (placement) {
    case "top":
      top = rect.top - CARD_HEIGHT_ESTIMATE - margin;
      left = centerX - CARD_WIDTH / 2;
      break;
    case "left":
      top = centerY - CARD_HEIGHT_ESTIMATE / 2;
      left = rect.left - CARD_WIDTH - margin;
      break;
    case "right":
      top = centerY - CARD_HEIGHT_ESTIMATE / 2;
      left = rect.left + rect.width + margin;
      break;
    case "bottom":
    default:
      top = rect.top + rect.height + margin;
      left = centerX - CARD_WIDTH / 2;
      break;
  }
  if (top + CARD_HEIGHT_ESTIMATE > vh - 12) top = vh - CARD_HEIGHT_ESTIMATE - 12;
  if (top < 12) top = 12;
  if (left + CARD_WIDTH > vw - 12) left = vw - CARD_WIDTH - 12;
  if (left < 12) left = 12;
  return { top, left };
}
