import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/graphql": {
        target: "http://192.168.1.27",
        changeOrigin: true,
        secure: false,
        ws: true,
        cookieDomainRewrite: "",
      },
    },
  },
});
