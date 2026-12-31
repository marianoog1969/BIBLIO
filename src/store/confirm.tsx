// store/confirm.tsx — confirmación imperativa (modelo SIGEX), en Tailwind.
// confirmar(msg) → Promise<boolean>; pedirMotivo(titulo) → Promise<string|null>
// (motivo obligatorio, queda en observaciones/auditoría). Envolver con <ConfirmProvider>.

import { createContext, useContext, useState, useCallback, useRef, ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

interface OpcionesMotivo { mensaje?: string; textoBoton?: string; sugerencias?: string[] }
interface ConfirmCtx {
  confirmar: (mensaje: string) => Promise<boolean>;
  pedirMotivo: (titulo: string, opciones?: OpcionesMotivo) => Promise<string | null>;
}

const Ctx = createContext<ConfirmCtx | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const confirmar = useCallback((mensaje: string) =>
    new Promise<boolean>((resolve) => { resolverRef.current = resolve; setMsg(mensaje); }), []);
  const cerrar = (ok: boolean) => { resolverRef.current?.(ok); resolverRef.current = null; setMsg(null); };

  const [mot, setMot] = useState<(OpcionesMotivo & { titulo: string }) | null>(null);
  const [texto, setTexto] = useState("");
  const motRef = useRef<((m: string | null) => void) | null>(null);
  const pedirMotivo = useCallback((titulo: string, opciones?: OpcionesMotivo) =>
    new Promise<string | null>((resolve) => { motRef.current = resolve; setTexto(""); setMot({ titulo, ...opciones }); }), []);
  const cerrarMotivo = (v: string | null) => { motRef.current?.(v); motRef.current = null; setMot(null); };

  return (
    <Ctx.Provider value={{ confirmar, pedirMotivo }}>
      {children}
      {msg && (
        <div className="fixed inset-0 z-[200] bg-black/40 flex items-center justify-center" onClick={() => cerrar(false)}>
          <div className="bg-white rounded-lg p-6 w-full max-w-md shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5" />
              <p className="text-sm text-gray-700 whitespace-pre-line flex-1">{msg}</p>
            </div>
            <div className="flex gap-2 justify-end mt-5">
              <button className="text-sm px-4 py-2 text-gray-700 hover:text-gray-900" onClick={() => cerrar(false)}>Cancelar</button>
              <button className="text-sm px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white" onClick={() => cerrar(true)}>Aceptar</button>
            </div>
          </div>
        </div>
      )}
      {mot && (
        <div className="fixed inset-0 z-[200] bg-black/40 flex items-center justify-center" onClick={() => cerrarMotivo(null)}>
          <div className="bg-white rounded-lg p-6 w-full max-w-md shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold text-gray-900">{mot.titulo}</p>
            {mot.mensaje && <p className="text-sm text-gray-600 whitespace-pre-line">{mot.mensaje}</p>}
            <textarea autoFocus value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder="Indica el motivo (queda en observaciones y en auditoría)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-[70px]"
              onKeyDown={(e) => { if (e.key === "Escape") cerrarMotivo(null);
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && texto.trim().length >= 3) cerrarMotivo(texto.trim()); }} />
            {mot.sugerencias?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {mot.sugerencias.map((t) => (
                  <button key={t} type="button" onClick={() => setTexto(t)}
                    className="text-xs px-2 py-1 rounded-md border border-gray-200 hover:bg-gray-100 text-gray-600">{t}</button>
                ))}
              </div>) : null}
            <div className="flex gap-2 justify-end">
              <button className="text-sm px-4 py-2 text-gray-700" onClick={() => cerrarMotivo(null)}>Cancelar</button>
              <button className="text-sm px-4 py-2 rounded-lg bg-blue-600 text-white disabled:bg-gray-300"
                disabled={texto.trim().length < 3} onClick={() => cerrarMotivo(texto.trim())}>
                {mot.textoBoton ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useConfirm(): ConfirmCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useConfirm fuera de ConfirmProvider");
  return c;
}
