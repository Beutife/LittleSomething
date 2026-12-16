import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: { DEFAULT: "#FFF8F1", 100: "#FFF3E6", 200: "#FBE7D3" },
        coral: { DEFAULT: "#F2675A", deep: "#BE3A2E", 600: "#B4352A", 100: "#FDE3DF" },
        apricot: { DEFAULT: "#F79A57", 100: "#FDEBDC" },
        plum: { DEFAULT: "#4A1D4F", 700: "#3A143E", 500: "#6B3471", 100: "#EFE3F0" },
        ink: { DEFAULT: "#2A1B2C", muted: "#6B5B6D" },
      },
      fontFamily: { sans: ["var(--font-sans)", "system-ui", "sans-serif"] },
      boxShadow: { soft: "0 6px 24px -8px rgba(74, 29, 79, 0.18)" },
      borderRadius: { xl2: "1.25rem" },
    },
  },
  plugins: [],
} satisfies Config;
