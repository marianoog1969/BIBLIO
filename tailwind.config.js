// tailwind.config.js — configuración base con la paleta corporativa del CIS.
// Tema oscuro por clase: añade "dark" a <html> para activarlo.
// Uso en clases: bg-cis-azul, text-cis-naranja, etc. Los azules estándar de
// Tailwind (blue-600/700) se usan tal cual en login y botones, como en Permisos.

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        cis: {
          azul:     "#1B3A6B", // azul oscuro (portadas, cabeceras PDF internas)
          primario: "#2563A8", // azul medio
          claro:    "#4A90D9",
          naranja:  "#E8601C", // acento
          rojo:     "#C0392B", // acciones destructivas
        },
      },
    },
  },
  plugins: [],
};
