import { defineConfig } from "vite";

// Sem plugin SSL: o HTTPS é fornecido pelo túnel (Cloudflare/ngrok),
// que tem um certificado válido que o iPhone aceita.
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,        // aceita o domínio *.trycloudflare.com / *.ngrok
    hmr: { clientPort: 443 },  // o hot-reload passa pelo túnel HTTPS
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
});