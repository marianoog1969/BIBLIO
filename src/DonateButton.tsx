// DonateButton.tsx — botón "♥ Donar" (Tailwind)..
// Abre PayPal con el comando Tauri `open_url` (comandos_url.rs), que valida el enlace.

import { invoke } from "@tauri-apps/api/core";
import { PAYPAL_URL } from "./credits";

interface DonateButtonProps {
  compacto?: boolean;
  className?: string;
}

export default function DonateButton({ compacto = false, className = "" }: DonateButtonProps) {
  const donar = async () => {
    try { await invoke("open_url", { url: PAYPAL_URL }); }
    catch (e) { console.error("No se pudo abrir el enlace de donación:", e); }
  };

  return (
    <button type="button" onClick={donar} title="Donar (PayPal)" aria-label="Donar"
      className={`inline-flex items-center gap-1.5 text-sm text-rose-600 hover:text-rose-700 ${className}`}>
      <span aria-hidden="true">♥</span>
      {!compacto && <span>Donar</span>}
    </button>
  );
}
