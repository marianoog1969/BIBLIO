// AboutDialog.tsx — diálogo "Acerca de" (Tailwind).

import { CREDITS } from "./credits";
import DonateButton from "./DonateButton";
import logo from "./assets/logo.png";

interface AboutDialogProps {
  abierto: boolean;
  onCerrar: () => void;
  onManual: () => void;
}

export default function AboutDialog({ abierto, onCerrar, onManual }: AboutDialogProps) {
  if (!abierto) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Acerca de" onClick={onCerrar}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-cis-noche/60">
      <div onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl p-6 min-w-80 max-w-md shadow-2xl">
        <img src={logo} alt="" className="w-14 h-14 mb-4" />
        <h2 className="text-xl font-semibold mb-1">{CREDITS.appName}</h2>
        <p className="text-sm text-gray-700">Versión {CREDITS.version}</p>
        <p className="text-sm text-gray-700">{CREDITS.creadoPor}</p>
        <p className="text-sm text-gray-500">{CREDITS.tecnologias}</p>
        <p className="text-sm text-gray-500">© {CREDITS.anio}</p>

        <div className="flex gap-2 justify-end items-center mt-5">
          <button type="button" onClick={onManual} className="btn-s mr-auto">Manual</button>
          <DonateButton className="btn-s" />
          <button type="button" onClick={onCerrar}
            className="btn-p">Cerrar</button>
        </div>
      </div>
    </div>
  );
}
