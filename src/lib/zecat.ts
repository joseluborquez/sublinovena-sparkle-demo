// Integración con la API 2.0 de Zecat Chile (ver "DOC-API-ZECAT CHILE" 2.0, no versionado).
// Requiere ZECAT_API_TOKEN (ver .env.example), enviado como "Authorization: Bearer".
// Todo el fetch ocurre en el servidor: el token nunca llega al cliente.
import { createProviderCache } from "@/lib/provider-cache";
import type { Product } from "@/data/products";

const API_BASE = "https://api.zecat.cl/v1/generic_product";
const PAGE_LIMIT = 50;
// Zecat pide consultar el listado como máximo cada hora.
const CACHE_TTL_MS = 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 60_000;

// Solo importamos las "familias" que son rubros; las de campaña (Próximos Arribos,
// 2026 Reingresos/Novedades/Felices Fiestas) y Packaging se descartan. Si un producto
// tiene varias familias gana la primera de la lista (de más específica a más general).
const FAMILIAS: ReadonlyArray<readonly [zecat: string, categoria: string]> = [
  ["Hydra Go", "Botellas"],
  ["Mates y termos", "Botellas"],
  ["Drinkware", "Botellas"],
  ["Jockey", "Jockey - Gorros y Sombreros"],
  ["Llaveros", "Llaveros"],
  ["Cuadernos", "Cuadernos-Libretas"],
  ["Escritura", "Escritura"],
  ["Bolsos y Mochilas", "Mochilas"],
  ["Bolsas y Tote Bags", "Bolsas y Tote Bags"],
  ["Coolers y luncheras", "Coolers y Luncheras"],
  ["Paraguas", "Paraguas"],
  ["Uniformes", "Vestuario y Ropa de Trabajo"],
  ["Apparel", "Vestuario y Ropa de Trabajo"],
  ["Tecnología", "Otros Tecnológicos"],
  ["Escritorio", "Escritorio y Oficina"],
  ["Viajes", "Viajes y Vacaciones"],
  ["Deporte", "Entretención y Outdoor"],
  ["Hogar y Tiempo Libre", "Hogar y Decoración"],
  ["Sustentables", "Amigables"],
];

type ZecatVariant = {
  id: string | number;
  sku: string;
  element_description_1?: string | null;
  stock: string | number | null;
};
type ZecatImage = {
  image_url: string | null;
  main?: boolean;
  order?: number | string | null;
  // Color al que pertenece la foto ("Rojo / Rojo / ."); vacío o "." si es general.
  variant?: string | null;
};
type ZecatRawProduct = {
  id: string | number;
  external_id: string;
  name: string;
  description: string | null;
  price: number | null;
  discountPrice: number | null;
  families: { description: string }[];
  images: ZecatImage[];
  products: ZecatVariant[];
};
type ZecatResponse = { total_pages: number; count: number; generic_products: ZecatRawProduct[] };

function categoriaDe(raw: ZecatRawProduct): string | null {
  const names = new Set(raw.families.map((f) => f.description.trim()));
  return FAMILIAS.find(([zecat]) => names.has(zecat))?.[1] ?? null;
}

// La portada de Zecat (`main`) es siempre un montaje con el logo de otra empresa de
// ejemplo (Kappa, Nestlé, Ferrari, "We ♥ logos"…) más su marca TAHG: nunca se usa.
// Las fotos asociadas a un color son el producto solo sobre fondo blanco, así que se
// prefieren. Las fotos generales (sin color) pueden ser otra copia de la portada con
// la marca TAHG, por eso solo se usan si el producto no trae fotos por color.
function cleanImageUrls(images: ZecatImage[]): string[] {
  const sinPortada = images.filter((i) => !i.main && i.image_url);
  const esGeneral = (i: ZecatImage) =>
    !i.variant || i.variant.trim() === "" || i.variant.trim() === ".";
  const porColor = sinPortada.filter((i) => !esGeneral(i));
  return (porColor.length > 0 ? porColor : sinPortada)
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
    .map((i) => i.image_url as string);
}

function normalize(raw: ZecatRawProduct, categoria: string): Product | null {
  // Variantes sin stock no se muestran; si no queda ninguna, se oculta el producto.
  const variants = raw.products.filter((v) => Number(v.stock ?? 0) > 0);
  if (variants.length === 0) return null;

  // Si la única foto era la portada con logo de otra empresa, mejor no mostrar el producto.
  const urls = cleanImageUrls(raw.images);
  if (urls.length === 0) return null;
  const image = urls[0] ?? "";
  const price = raw.discountPrice ?? raw.price ?? 0;

  return {
    id: `zecat-${raw.id}`,
    sku: raw.external_id || null,
    name: raw.name,
    topCategory: categoria,
    category: categoria,
    description: raw.description?.trim() ?? "",
    notes: [],
    image,
    images: Array.from(new Set(urls)).filter((u) => u !== image),
    source: "zecat",
    tiers: Array.from(new Set(variants.map((v) => v.element_description_1?.trim() || v.sku))).map(
      (label) => ({ label, price }),
    ),
    tiersLabel: "Variantes disponibles (Color)",
  };
}

async function fetchPage(token: string, page: number): Promise<ZecatResponse> {
  const res = await fetch(`${API_BASE}?page=${page}&limit=${PAGE_LIMIT}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Zecat API respondió ${res.status} (página ${page})`);
  return (await res.json()) as ZecatResponse;
}

async function load(): Promise<Product[]> {
  const token = process.env["ZECAT_API_TOKEN"];
  if (!token) throw new Error("ZECAT_API_TOKEN no está configurada.");

  const first = await fetchPage(token, 1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, i) => fetchPage(token, i + 2)),
  );
  return [first, ...rest]
    .flatMap((r) => r.generic_products)
    .flatMap((raw) => {
      const categoria = categoriaDe(raw);
      const product = categoria ? normalize(raw, categoria) : null;
      return product ? [product] : [];
    });
}

// Solo servidor: se usa dentro de los server functions de catalog-server.ts.
export const zecat = createProviderCache({
  name: "Zecat",
  ttlMs: CACHE_TTL_MS,
  load,
  secrets: ["ZECAT_API_TOKEN"],
});
