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
    setToasts((t) => [...t, { id, tipo, mensaje }]);
    // Los errores se quedan más tiempo en pantalla.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tipo === "ok" ? 5000 : 9000);
  }, []);

  const quitar = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  const icono = { ok: CheckCircle2, error: XCircle, aviso: AlertTriangle };
  const color = { ok: "border-emerald-300 bg-emerald-50 text-emerald-800",
                  error: "border-red-300 bg-red-50 text-red-800",
                  aviso: "border-amber-300 bg-amber-50 text-amber-800" };

  return (
    <Ctx.Provider value={{ avisar }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[200] flex flex-col gap-2 w-80">
        {toasts.map((t) => {
          const Icono = icono[t.tipo];
          return (
            <div key={t.id} className={`flex items-start gap-2 border rounded-lg px-3 py-2 shadow ${color[t.tipo]}`}>
              <Icono className="w-4 h-4 mt-0.5 shrink-0" />
              <span className="text-sm flex-1">{t.mensaje}</span>
              <button onClick={() => quitar(t.id)} className="opacity-60 hover:opacity-100"><X className="w-4 h-4" /></button>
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
