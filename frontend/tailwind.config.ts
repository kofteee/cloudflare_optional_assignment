/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      colors: {
        // Terminal dark palette
        terminal: {
          bg: "#0d1117",
          surface: "#161b22",
          border: "#30363d",
          muted: "#484f58",
          text: "#e6edf3",
          dim: "#8b949e",
          accent: "#f78166",
          green: "#3fb950",
          blue: "#58a6ff",
          orange: "#d29922",
          purple: "#bc8cff",
        },
      },
      animation: {
        "fade-in": "fadeIn 0.3s ease-out",
        "slide-up": "slideUp 0.25s ease-out",
        "blink": "blink 1s step-end infinite",
        "pulse-dot": "pulseDot 1.5s ease-in-out infinite",
        "typing": "typing 0.5s steps(1) infinite",
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        slideUp: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        blink: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0" },
        },
        pulseDot: {
          "0%, 100%": { opacity: "0.4", transform: "scale(0.8)" },
          "50%": { opacity: "1", transform: "scale(1.2)" },
        },
      },
      boxShadow: {
        glow: "0 0 20px rgba(88, 166, 255, 0.15)",
        "glow-accent": "0 0 20px rgba(247, 129, 102, 0.15)",
      },
    },
  },
  plugins: [],
};
