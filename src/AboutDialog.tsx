// AboutDialog.tsx — diálogo "Acerca de" (Tailwind).

import { CREDITS } from "./credits";
import DonateButton from "./DonateButton";

interface AboutDialogProps {
  abierto: boolean;
  onCerrar: () => void;
  onManual: () => void;
}

export default function AboutDialog({ abierto, onCerrar, onManual }: AboutDialogProps) {
  if (!abierto) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Acerca de" onClick={onCerrar}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50">
      <div onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-lg p-6 min-w-80 max-w-md shadow-2xl">
        <h2 className="text-lg font-bold mb-2">{CREDITS.appName}</h2>
        <p className="text-sm text-gray-700">Versión {CREDITS.version}</p>
        <p className="text-sm text-gray-700">{CREDITS.creadoPor}</p>
        <p className="text-sm text-gray-500">{CREDITS.tecnologias}</p>
        <p className="text-sm text-gray-500">© {CREDITS.anio}</p>

        <div className="flex gap-2 justify-end items-center mt-5">
          <button type="button" onClick={onManual} className="text-sm text-gray-700 hover:text-gray-900">Manual</button>
          <DonateButton />
          <button type="button" onClick={onCerrar}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-1.5 rounded-lg">Cerrar</button>
        </div>
      </div>
    </div>
  );
}
