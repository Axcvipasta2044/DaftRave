import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#05070B",
        panel: "#0B1018",
        surface: "#101824",
        blue: "#1677FF",
        "blue-bright": "#299DFF",
        muted: "#8290A5",
      },
    },
  },
  plugins: [],
};

export default config;
