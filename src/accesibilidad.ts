// accesibilidad.ts — tamaño de letra ajustable (modelo SIGEX).
// Toda la interfaz usa rem (Tailwind), así que basta con cambiar el font-size
// de <html>. Se guarda por usuario en este equipo.
// Atajos: Ctrl + «+» más grande, Ctrl + «-» más pequeño, Ctrl + 0 normal.

import { useEffect, useState } from "react";

export type TamanoLetra = "normal" | "grande" | "muy_grande";
export const TAMANOS: { key: TamanoLetra; label: string; px: number }[] = [
  { key: "normal",     label: "Normal",     px: 16 },
  { key: "grande",     label: "Grande",     px: 18.4 },
  { key: "muy_grande", label: "Muy grande", px: 20.8 },
];

const clave = (usuario: string) => `tamanoLetra.${usuario || "_"}`;
const EVENTO = "app-tamano-letra";

export function leerTamano(usuario: string): TamanoLetra {
  try {
    const v = localStorage.getItem(clave(usuario)) as TamanoLetra | null;
    return v && TAMANOS.some((t) => t.key === v) ? v : "normal";
  } catch { return "normal"; }
}

export function aplicarTamano(t: TamanoLetra) {
  const px = TAMANOS.find((x) => x.key === t)?.px ?? 16;
  document.documentElement.style.fontSize = `${px}px`;
}

export function guardarTamano(usuario: string, t: TamanoLetra) {
  try { localStorage.setItem(clave(usuario), t); } catch {}
  aplicarTamano(t);
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: t }));
}

/** Aplica el tamaño del usuario, escucha cambios y devuelve [tamaño, cambiar]. */
export function useTamanoLetra(usuario: string): [TamanoLetra, (t: TamanoLetra) => void] {
  const [t, setT] = useState<TamanoLetra>(() => leerTamano(usuario));
  useEffect(() => { const v = leerTamano(usuario); setT(v); aplicarTamano(v); }, [usuario]);
  useEffect(() => {
    const onCambio = (e: Event) => setT((e as CustomEvent).detail as TamanoLetra);
    window.addEventListener(EVENTO, onCambio);
    return () => window.removeEventListener(EVENTO, onCambio);
  }, []);
  return [t, (nuevo) => { setT(nuevo); guardarTamano(usuario, nuevo); }];
}

/** Atajos globales de tamaño de letra. Montar una sola vez. */
export function useAtajosTamano(usuario: string) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return;
      const i = TAMANOS.findIndex((x) => x.key === leerTamano(usuario));
      let nuevo: number | null = null;
      if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") nuevo = Math.min(i + 1, TAMANOS.length - 1);
      else if (e.key === "-" || e.code === "NumpadSubtract") nuevo = Math.max(i - 1, 0);
      else if (e.key === "0" || e.code === "Numpad0") nuevo = 0;
      if (nuevo === null) return;
      e.preventDefault();
      guardarTamano(usuario, TAMANOS[nuevo].key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [usuario]);
}
