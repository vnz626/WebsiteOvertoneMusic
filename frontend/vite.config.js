import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (
            id.includes("/react/") ||
            id.includes("\\react\\") ||
            id.includes("/react-dom/") ||
            id.includes("\\react-dom\\") ||
            id.includes("/react-router-dom/") ||
            id.includes("\\react-router-dom\\") ||
            id.includes("/react-router/") ||
            id.includes("\\react-router\\") ||
            id.includes("/scheduler/") ||
            id.includes("\\scheduler\\")
          ) {
            return "vendor-react";
          }
          if (id.includes("recharts")) {
            return "vendor-recharts";
          }
          if (
            id.includes("d3-") ||
            id.includes("victory-vendor") ||
            id.includes("internmap") ||
            id.includes("delaunator") ||
            id.includes("robust-predicates")
          ) {
            return "vendor-d3";
          }
          if (id.includes("lucide-react")) {
            return "vendor-icons";
          }
          if (id.includes("axios") || id.includes("react-hot-toast")) {
            return "vendor-utils";
          }
        },
      },
    },
  },
});
