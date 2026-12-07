// Une los catálogos de todos los proveedores externos. Solo servidor: se usa dentro
// de los server functions de catalog-server.ts y de /api/estado-proveedores.
// Cada proveedor falla por separado: si uno cae, el catálogo sigue con los demás.
import type { Product } from "@/data/products";
import { imblasco } from "@/lib/imblasco";
import { stocksur } from "@/lib/stocksur";
import { zecat } from "@/lib/zecat";

const providers = [imblasco, stocksur, zecat];

export async function getExternalProducts(): Promise<Product[]> {
  // Los productos repetidos entre proveedores se muestran todos (cada uno con su id);
  // esto solo evita que un mismo id aparezca dos veces.
  const lists = await Promise.all(providers.map((p) => p.get()));
  const seen = new Set<string>();
  return lists.flat().filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

export function getProviderStatuses() {
  return providers.map((p) => p.status());
}
