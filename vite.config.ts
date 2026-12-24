import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { kgStoragePlugin } from "./vite-plugin-kg-storage";

export default defineConfig(({ mode }) => {
  // The debugging build of React makes the map several times slower, so use it only
  // when asked for: `npm run dev:debug`.
  if (mode !== "debug") process.env.NODE_ENV = "production";
  return { plugins: [react(), tailwindcss(), kgStoragePlugin()] };
});
