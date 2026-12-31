// store/toast.tsx — avisos propios de la app (modelo SIGEX), en Tailwind.
// No bloquean la pantalla y tienen el mismo aspecto en todas partes.
// Uso: envolver la app con <ToastProvider> y llamar useToast().avisar(msg, tipo).

import { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { CheckCircle2, XCircle, AlertTriangle, X } from "lucide-react";

type Tipo = "ok" | "error" | "aviso";
interface Toast { id: number; tipo: Tipo; mensaje: string }
interface ToastCtx { avisar: (mensaje: string, tipo?: Tipo) => void }

const Ctx = createContext<ToastCtx | null>(null);
let contador = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const avisar = useCallback((mensaje: string, tipo: Tipo = "ok") => {
    const id = ++contador;
    setToasts([{ id, tipo, mensaje }]); // el más reciente sustituye al anterior
    // Los errores se quedan más tiempo en pantalla.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tipo === "ok" ? 5000 : 9000);
  }, []);

  const quitar = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  const icono = { ok: CheckCircle2, error: XCircle, aviso: AlertTriangle };
  const color = { ok: "bg-emerald-50 text-emerald-800 ring-emerald-800/15",
                  error: "bg-red-50 text-red-800 ring-red-800/15",
                  aviso: "bg-amber-50 text-amber-800 ring-amber-800/15" };

  return (
    <Ctx.Provider value={{ avisar }}>
      {children}
      {/* Abajo a la izquierda, lejos del buscador y de los botones, y sin capturar los clics, para no estorbar a lo que hay debajo. */}
      <div className="fixed bottom-5 left-[7rem] z-[200] flex flex-col gap-2 w-96 pointer-events-none">
        {toasts.map((t) => {
          const Icono = icono[t.tipo];
          return (
            <div key={t.id} className={`flex items-start aviso gap-2.5 ring-1 rounded-xl px-4 py-3 shadow-lg font-medium ${color[t.tipo]}`}>
              <Icono className="w-4 h-4 mt-0.5 shrink-0" />
              <span className="text-sm flex-1">{t.mensaje}</span>
              <button onClick={() => quitar(t.id)} aria-label="Cerrar aviso" className="pointer-events-auto opacity-60 hover:opacity-100"><X className="w-4 h-4" /></button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast fuera de ToastProvider");
  return c;
}
