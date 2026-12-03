import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api/employees": {
        target: "http://127.0.0.1:8001",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/api/departments": {
        target: "http://127.0.0.1:8002",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});