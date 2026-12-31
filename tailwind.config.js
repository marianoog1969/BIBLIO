// tailwind.config.js — paleta corporativa (cis) y colores propios de la app (tinta y marca).
// Tema oscuro por clase: añade "dark" a <html> para activarlo.

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: { sans: ['"Hanken Grotesk Variable"', '"Segoe UI"', "system-ui", "sans-serif"] },
      colors: {
        cis: {
          azul:     "#1B3A6B", // azul oscuro (portadas, cabeceras PDF internas)
          primario: "#2563A8", // azul medio
          claro:    "#4A90D9",
          naranja:  "#E8601C", // acento
          rojo:     "#C0392B", // acciones destructivas
        },
        // Aspecto «Mostrador»: grafito, blanco y un verde para lo que se puede hacer.
        tinta: "#17191E",
        marca: { 50: "#E8F5F0", 100: "#CDE9DF", 200: "#A5D8C6", 500: "#17997A", 600: "#0F7B5F", 700: "#0B614B" },
        gray: { 50: "#F7F8F8", 100: "#F1F4F3", 200: "#E4E8E8", 300: "#CBD1D3", 400: "#8A9299", 500: "#626A72", 600: "#4B525A", 700: "#363C43", 800: "#1F2328", 900: "#17191E" },
      },
    },
  },
  plugins: [],
};
