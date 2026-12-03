import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  worker: { format: "es" },
  build: {
    rollupOptions: {
      input: [
        "index.html",
        "en/index.html",
        "guide/index.html",
        "en/guide/index.html",
      ],
    },
  },
});
