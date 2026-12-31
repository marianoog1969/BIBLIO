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
      fontFamily: { sans: ['"Instrument Sans Variable"', '"Segoe UI"', "system-ui", "sans-serif"] },
      colors: {
        cis: {
          azul:     "#1B3A6B", // azul oscuro (portadas, cabeceras PDF internas)
          noche:    "#0F2140", // fondo de la estantería y velo de los diálogos
          primario: "#2563A8", // azul medio
          claro:    "#4A90D9",
          naranja:  "#E8601C", // acento
          rojo:     "#C0392B", // acciones destructivas
        },
        // Grises fríos y azul propios: sustituyen a los de Tailwind en toda la interfaz.
        marco: "#E6ECF5",
        gray: { 50: "#F5F7FB", 100: "#EBEFF6", 200: "#DEE4EE", 300: "#C6CFDE", 400: "#8792A6", 500: "#5C687D", 600: "#475369", 700: "#323D52", 800: "#1B2638", 900: "#101A2B" },
        blue: { 50: "#EDF3FF", 100: "#DBE6FF", 200: "#BBD0FF", 300: "#8DB0FB", 400: "#5A8AF2", 500: "#3A6FE6", 600: "#2459CF", 700: "#1B47A8" },
      },
    },
  },
  plugins: [],
};
