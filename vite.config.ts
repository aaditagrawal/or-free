import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Connect } from "vite";
import { catalogueSource, projectCatalogue } from "./src/worker/catalogue.ts";

const catalogue: Connect.NextHandleFunction = (req, res, next) => {
  const source = catalogueSource(req.url?.split("?")[0] ?? "");
  if (!source) return next();
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end();
    return;
  }
  void projectCatalogue(source)
    .then(async (response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(await response.text());
    })
    .catch(() => res.destroy());
};
export default defineConfig({
  plugins: [
    react(),
    {
      name: "catalogue",
      configureServer(server) {
        server.middlewares.use(catalogue);
      },
      configurePreviewServer(server) {
        server.middlewares.use(catalogue);
      },
    },
  ],
  build: {
    minify: "oxc",
  },
  server: {
    proxy: {
      "/api/models": {
        target: "https://orca.orb.town",
        changeOrigin: true,
        rewrite: () => "/api/preview/v2/models",
        secure: true,
      },
    },
  },
});
