import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        soil: {
          50: "#f7f5f0",
          100: "#efeae0",
          200: "#dfd7c6",
          300: "#c9bba1",
          400: "#a89578",
          500: "#857258",
          600: "#63533f",
          700: "#473b2d",
          800: "#2e261d",
          900: "#1c1917",
        },
        dharti: {
          50: "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#16a34a",
          600: "#15803d",
          700: "#166534",
          800: "#14532d",
          900: "#0b361d",
        },
        harvest: {
          50: "#fffbeb",
          100: "#fef3c7",
          200: "#fde68a",
          300: "#fcd34d",
          400: "#f59e0b",
          500: "#d97706",
          600: "#b45309",
          700: "#92400e",
          800: "#78350f",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        hindi: ["var(--font-noto-devanagari)", "var(--font-inter)", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(28 25 23 / 0.04), 0 1px 3px 0 rgb(28 25 23 / 0.06)",
        elevated: "0 8px 24px -6px rgb(28 25 23 / 0.12), 0 2px 6px -1px rgb(28 25 23 / 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
