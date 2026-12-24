// Server functions del catálogo. Todo el cruce con los proveedores externos ocurre
// acá, en el servidor, y al navegador solo viaja lo que cada página muestra: nunca el
// catálogo completo (antes la página pesaba ~4 MB por eso).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { categories, products, type Product } from "@/data/products";
import { buildTopCategories, type TopCategory } from "@/lib/catalog-categories";
import { getExternalProducts } from "@/lib/external-products";
import { productMatches, SEARCH_LIMIT } from "@/lib/product-search";

const localCategoryOrder = categories.filter((c) => c !== "Todos");
// Las tarjetas muestran 3 líneas de descripción; no hace falta mandar más.
const CARD_DESCRIPTION_CHARS = 220;

// Versión liviana de un producto para las tarjetas del catálogo. Los productos propios
// van completos (muestran precios por cantidad); los externos no muestran precios, así
// que se omiten tramos y galería, y la descripción se recorta.
function toCardProduct(p: Product): Product {
  if (p.source === "sublinovena") return p;
  const description =
    p.description.length > CARD_DESCRIPTION_CHARS
      ? `${p.description.slice(0, CARD_DESCRIPTION_CHARS).trimEnd()}…`
      : p.description;
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    topCategory: p.topCategory,
    category: p.category,
    description,
    tiers: [],
    notes: [],
    image: p.image,
    ...(p.source ? { source: p.source } : {}),
  };
}

// Los precios que entregan las APIs de los proveedores son costos internos: nunca deben
// salir del servidor, ni siquiera ocultos en los datos de la página o en el JSON-LD.
function toPublicProduct(p: Product): Product {
  if (p.source === "sublinovena") return p;
  const { tiersLabel: _tiersLabel, ...rest } = p;
  return { ...rest, tiers: [] };
}

async function getAllProducts(): Promise<Product[]> {
  try {
    return [...products, ...(await getExternalProducts())];
  } catch (error) {
    // Pase lo que pase con los proveedores, la página igual muestra los productos propios.
    console.error("No se pudieron cargar los productos externos:", error);
    return products;
  }
}

export const getCatalogHome = createServerFn({ method: "GET" })
  .validator(z.object({ q: z.string().optional() }))
  .handler(
    async ({
      data,
    }): Promise<{ topCategories: TopCategory[]; results: Product[]; totalResults: number }> => {
      const all = await getAllProducts();
      const topCategories = buildTopCategories(all, localCategoryOrder);
      const query = data.q?.trim().toLowerCase() ?? "";
      if (!query) return { topCategories, results: [], totalResults: 0 };
      const matches = all.filter((p) => productMatches(p, query));
      return {
        topCategories,
        results: matches.slice(0, SEARCH_LIMIT).map(toCardProduct),
        totalResults: matches.length,
      };
    },
  );

export const getCategoryPage = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string() }))
  .handler(async ({ data }) => {
    const all = await getAllProducts();
    const topCategories = buildTopCategories(all, localCategoryOrder);
    const topCategory = topCategories.find((c) => c.slug === data.slug);
    if (!topCategory) return null;
    return {
      categoryName: topCategory.name,
      categoryProducts: all.filter((p) => p.topCategory === topCategory.name).map(toCardProduct),
      topCategories,
    };
  });

export const getProductPage = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const localProduct = products.find((p) => p.id === data.id);
    const pool = localProduct ? products : await getAllProducts();
    const product = localProduct ?? pool.find((p) => p.id === data.id);
    if (!product) return null;
    const related = pool
      .filter((p) => p.category === product.category && p.id !== product.id)
      .slice(0, 4)
      .map(toCardProduct);
    return { product: toPublicProduct(product), related };
  });
