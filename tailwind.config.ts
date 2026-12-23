import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#14532D", // NammaPete Forest Green
          600: "#106038",
          700: "#0C3B1F",
          800: "#092E18",
          900: "#062111",
          950: "#031209",
        },
        coastal: {
          50: "#ecfeff",
          100: "#cffafe",
          500: "#087F8C", // Coastal Teal
          600: "#066873",
          700: "#05525B",
        },
        cream: {
          50: "#FFFDF9",
          100: "#FFF8ED", // Warm Cream
          200: "#FDEFD9",
        },
        route: {
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#fb923c",
          500: "#F97316", // Sunset Orange
          600: "#ea580c",
          700: "#c2410c",
          800: "#9a3412",
          900: "#7c2d12",
        },
        coral: {
          50: "#fff1f2",
          100: "#ffe4e6",
          200: "#fecdd3",
          300: "#fda4af",
          400: "#fb7185",
          500: "#e11d48",
          600: "#be123c",
          700: "#9f1239",
        },
        ui: {
          primary: "#14532D",
          primaryDark: "#0C3B1F",
          primaryLight: "#FFF8ED",
          accent: "#F97316",
          secondary: "#087F8C",
          amber: "#F59E0B",
          green: "#106038",
          dark: "#17251D",
          gray: "#4B5E52",
          lightGray: "#F8F9F5",
          card: "#FFFFFF",
          border: "#A3B8A5",
          borderSecondary: "#D1DDD3",
          borderActive: "#14532D",
        }
      },
    },
  },
  plugins: [],
};
export default config;
