// ui.tsx — piezas comunes de la interfaz.
import { InputHTMLAttributes, ReactNode, RefObject, useCallback, useEffect, useRef, useState } from "react";
import { LucideIcon, X } from "lucide-react";
import { useToast } from "./store/toast";

export function Modal({ titulo, onCerrar, children, ancho = "max-w-2xl" }: { titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string }) {
  // Solo se cierra con Escape o con la X, para no perder lo escrito por un clic fuera.
  const cerrar = useRef(onCerrar); cerrar.current = onCerrar;
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); cerrar.current(); } };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  return (
    <div className="fixed inset-0 z-[100] bg-tinta/60 flex items-center justify-center p-6" data-modal>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`bg-white rounded-2xl shadow-2xl w-full ${ancho} max-h-full flex flex-col`}>
        <header className="flex items-center justify-between px-6 pt-5 pb-1">
          <h2 className="text-xl font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="p-1.5 -mr-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </header>
        <div className="overflow-y-auto px-6 pb-6 pt-4">{children}</div>
      </div>
    </div>
  );
}

export function Campo({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="block text-[0.8125rem] font-medium text-gray-600 mb-1.5">{label}</span>{children}</label>;
}

export function Cabecera({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return <div className="flex items-center gap-2.5 flex-wrap mb-6 min-h-[2.375rem]"><h1 className="text-[1.75rem] leading-tight font-semibold mr-auto">{titulo}</h1>{children}</div>;
}

/** El campo grande de cada pantalla. `destacado`: el del mostrador, siempre listo para leer códigos. */
export function Buscador({ icono: Icono, nota, destacado = false, refe, ...props }: { icono: LucideIcon; nota?: string; destacado?: boolean; refe?: RefObject<HTMLInputElement> } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="relative block flex-1">
      <Icono className="w-6 h-6 absolute left-5 top-1/2 -translate-y-1/2 text-marca-600" />
      <input ref={refe} {...props} className={`w-full h-16 pl-[3.75rem] rounded-2xl bg-gray-100 border-2 text-lg placeholder:text-gray-500 focus:outline-none focus:border-marca-600 focus:ring-0 ${destacado ? "border-marca-600/40" : "border-transparent"} ${nota ? "pr-40" : "pr-5"}`} />
      {nota && <span className="absolute right-5 top-1/2 -translate-y-1/2 text-sm font-semibold text-marca-700">{nota}</span>}
    </span>);
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="px-6 py-12 text-center text-sm text-gray-500">{children}</p>;
}

export function Chip({ color, children }: { color: "verde" | "rojo" | "ambar" | "gris"; children: ReactNode }) {
  const c = { verde: "bg-emerald-50 text-emerald-800", rojo: "bg-red-50 text-red-800", ambar: "bg-amber-50 text-amber-800", gris: "bg-gray-100 text-gray-600" }[color];
  return <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-md whitespace-nowrap ${c}`}>{children}</span>;
}

/** Aviso cuando la lista está recortada. */
export function Recorte({ mostradas, total }: { mostradas: number; total: number }) {
  if (mostradas >= total) return null;
  return <p className="px-3 py-2 text-xs text-gray-500 border-t border-gray-200">Se muestran {mostradas} de {total}. Afina la búsqueda para ver el resto.</p>;
}

/** Carga datos al cambiar `deps`; ignora las respuestas que llegan tarde. */
export function useDatos<T>(cargar: () => Promise<T>, deps: unknown[], espera = 0): [T | null, () => void] {
  const [datos, setDatos] = useState<T | null>(null);
  const { avisar } = useToast();
  const turno = useRef(0);
  const f = useRef(cargar); f.current = cargar;
  const recargar = useCallback(() => {
    const n = ++turno.current;
    f.current().then((d) => { if (n === turno.current) setDatos(d); }).catch((e) => { if (n === turno.current) avisar(String(e), "error"); });
  }, [avisar]);
  useEffect(() => { const t = setTimeout(recargar, espera); return () => clearTimeout(t); }, [...deps, recargar]); // eslint-disable-line
  return [datos, recargar];
}

/** Ejecuta una acción mostrando el resultado o el error. Devuelve true si ha ido bien. */
export function useAccion() {
  const { avisar } = useToast();
  return useCallback(async (f: () => Promise<unknown>, ok?: string) => {
    try { await f(); if (ok) avisar(ok); return true; } catch (e) { avisar(String(e), "error"); return false; }
  }, [avisar]);
}
