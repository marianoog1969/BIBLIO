// credits.ts — constantes comunes de "Acerca de" y donación.
// Patrón estándar de las apps del CIS Guillermo Miranda (Murcia).

export const PAYPAL_URL = "https://www.paypal.me/marianoog";

export const CREDITS = {
  // Nombre visible de la aplicación (ajústalo en cada app).
  appName: "Biblioteca",
  // Versión actual (debe coincidir con Cargo.toml / package.json).
  version: "1.5.1",
  creadoPor: "Creado por Servicio de Informática CIS Guillermo Miranda de Murcia",
  // Tecnologías mostradas en el diálogo "Acerca de".
  tecnologias: "Tauri 2 · Rust · React/TypeScript",
  anio: new Date().getFullYear(),
} as const;
