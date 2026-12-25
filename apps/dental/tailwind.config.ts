import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";
import plugin from "tailwindcss/plugin";

// Colours that carry text on top. In dark mode the same blue cannot be light enough to read as a link
// and dark enough to have white letters over it, so what is filled has its own tone.
const fills = {
  primary: {
    DEFAULT: "hsl(var(--primary-fill))",
    foreground: "hsl(var(--primary-foreground))",
  },
  destructive: {
    DEFAULT: "hsl(var(--destructive-fill))",
    foreground: "hsl(var(--destructive-foreground))",
  },
};

// The screens write good, warning and bad numbers with these tones, and in light mode they were too pale
// to read in small letters. Only the text changes: each one takes the next darker tone (see base.css).
const readable = (name: string) => `rgb(var(--text-${name}) / <alpha-value>)`;
const texts = {
  emerald: { 600: readable("emerald") },
  green: { 600: readable("green") },
  amber: { 600: readable("amber") },
  yellow: { 600: readable("yellow") },
  orange: { 600: readable("orange") },
  red: { 500: readable("red") },
};

const config: Config = {
  darkMode: ["class"],
  // A finger does not hover: without this, what was tapped stayed painted as if the mouse were over it
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1280px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      // Without it every line without a colour was almost white, also in dark mode
      borderColor: { DEFAULT: "hsl(var(--border))" },
      backgroundColor: fills,
      textColor: texts,
      gradientColorStops: fills,
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Segoe UI"',
          "Roboto",
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        blob: {
          "0%": {
            transform: "translate(0px, 0px) scale(1)",
          },
          "33%": {
            transform: "translate(30px, -50px) scale(1.1)",
          },
          "66%": {
            transform: "translate(-20px, 20px) scale(0.9)",
          },
          "100%": {
            transform: "translate(0px, 0px) scale(1)",
          },
        },
        "blob-bounce": {
          "0%, 100%": {
            transform: "translate(0, 0) scale(1)",
          },
          "25%": {
            transform: "translate(20px, -30px) scale(1.05)",
          },
          "50%": {
            transform: "translate(0, 20px) scale(0.95)",
          },
          "75%": {
            transform: "translate(-20px, -10px) scale(1.02)",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        blob: "blob 7s infinite",
        "blob-bounce": "blob-bounce 10s infinite ease-in-out",
        "spin-slow": "spin 15s linear infinite",
      },
    },
  },
  plugins: [
    animate,
    plugin(({ addVariant }) => {
      // For what is used with a finger: phones and tablets of any width
      addVariant("touch", "@media (pointer: coarse)");
      // A phone with the keyboard open or held sideways, and any screen with very large letters
      addVariant("short", "@media (max-height: 30em)");
    }),
  ],
};

export default config;