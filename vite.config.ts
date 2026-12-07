// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: {
    // En Vercel, las funciones corren en São Paulo (gru1) en vez de Washington (iad1):
    // quedan más cerca de las APIs chilenas de Imblasco, Stocksur y Zecat.
    // Solo aplica al build de Vercel; en Lovable se ignora.
    // @ts-expect-error -- los tipos de @lovable.dev/vite-tanstack-config no declaran
    // `vercel`, pero se reenvía tal cual a nitro, que sí lo soporta.
    vercel: { functions: { regions: ["gru1"] } },
  },
});
