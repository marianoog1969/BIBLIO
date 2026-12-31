// lectorCodigos.ts — lector de códigos de barras USB o Bluetooth en modo teclado.
// El lector «teclea» el código muy rápido y termina con Intro. Si el cursor está en un
// campo, lo recibe ese campo; si no, se detecta aquí por la velocidad y se avisa a la pantalla.
import { useEffect, useRef } from "react";

const PAUSA_MAX = 80; // ms entre teclas; una persona escribe bastante más despacio
const LARGO_MIN = 3;

export function useLectorCodigos(alLeer: (codigo: string) => void) {
  const cb = useRef(alLeer); cb.current = alLeer;
  useEffect(() => {
    let buffer = "", ultima = 0;
    const f = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.ctrlKey || e.altKey || e.metaKey || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) || document.querySelector("[data-modal]")) { buffer = ""; return; }
      const ahora = performance.now();
      if (ahora - ultima > PAUSA_MAX) buffer = "";
      if (e.key === "Enter") {
        if (buffer.length >= LARGO_MIN) {
          // Evita que el Intro del lector pulse el botón que tenga el foco.
          e.preventDefault(); e.stopPropagation();
          cb.current(buffer);
        }
        buffer = "";
      } else if (e.key.length === 1) { buffer += e.key; ultima = ahora; }
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, []);
}
