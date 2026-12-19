import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: { 50: "#FBFAF6", 100: "#F4F2EC", 200: "#EAE7DE" },
        ink: {
          100: "#E7E4DA",
          200: "#D9D5C9",
          300: "#BDB8A9",
          400: "#8C877A",
          500: "#6D6959",
          600: "#5B5749",
          700: "#433F34",
          800: "#2A2720",
          900: "#17150F"
        },
        signal: { 50: "#FFF1EA", 100: "#FFE3D6", 300: "#FFA676", 400: "#FF7B45", 500: "#FF5B1F", 600: "#E4480F", 700: "#B83A0A" },
        moss: { 100: "#E2EEE5", 700: "#1E5C3A" },
        sun: { 300: "#FFD84D" }
      },
      fontFamily: {
        sans: ['"Archivo Variable"', "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      }
    }
  },
  plugins: []
};

export default config;
