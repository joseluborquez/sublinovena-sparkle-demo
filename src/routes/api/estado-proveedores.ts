// Diagnóstico de los proveedores externos: GET /api/estado-proveedores
// Muestra, por proveedor, cuántos productos hay en caché, desde cuándo y el último
// error (sin tokens). Sirve para saber al tiro por qué falta un proveedor en el catálogo.
// Ojo: en Vercel cada instancia tiene su propio caché, así que refleja la instancia que
// respondió.
import { createFileRoute } from "@tanstack/react-router";
import { getExternalProducts, getProviderStatuses } from "@/lib/external-products";

export const Route = createFileRoute("/api/estado-proveedores")({
  server: {
    handlers: {
      GET: async () => {
        // Espera la carga si la instancia recién arrancó, para no reportar 0 por estar fría.
        await getExternalProducts();
        return Response.json(
          { proveedores: getProviderStatuses(), generadoEn: new Date().toISOString() },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
