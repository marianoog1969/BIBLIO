// store/auth.ts — sesión del usuario autenticado (modelo común).
// Guarda usuario, rol y permisos tras el login; expone useAuth() y puede().
// Los permisos vienen del backend (iniciar_sesion); el backend revalida SIEMPRE.

import { useEffect, useState } from "react";

export interface Sesion { usuario: string; nombre: string; rol: string; permisos: string[]; debeCambiar: boolean }

let sesion: Sesion | null = null;
const oyentes = new Set<(s: Sesion | null) => void>();
const emitir = () => oyentes.forEach((f) => f(sesion));

export function entrar(s: Sesion) { sesion = s; emitir(); }
export function salir() { sesion = null; emitir(); }
export function sesionActual(): Sesion | null { return sesion; }

/** true si el usuario tiene la acción indicada (superadmin => siempre). */
export function puede(clave: string): boolean {
  if (!sesion) return false;
  if (sesion.rol.toLowerCase() === "superadmin") return true;
  return sesion.permisos.includes(clave);
}

export function useAuth(): Sesion | null {
  const [s, setS] = useState(sesion);
  useEffect(() => { oyentes.add(setS); return () => { oyentes.delete(setS); }; }, []);
  return s;
}
