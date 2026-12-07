// Integración con el catálogo API de Imblasco (ver MANUAL_USO.pdf en la raíz, no versionado).
// Requiere la variable de entorno IMBLASCO_API_KEY (ver .env.example) — nunca se expone al
// cliente: todo el fetch ocurre en el servidor (ver catalog-server.ts).
import { createProviderCache } from "@/lib/provider-cache";
import type { Product } from "@/data/products";

const API_BASE = "https://api.imblasco.cl/";
const CACHE_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 60_000;
// Categorías grandes de Imblasco que importamos. El resto del catálogo
// (Novedades, Ofertas, Línea Cobre, etc.) no se importa.
type Grupo = {
  // Prefijo de categoría en Imblasco; también es el valor del filtro `categoria` de la API.
  filtro: string;
  // Si se define, todos los productos del grupo caen bajo esta categoría grande
  // y la subcategoría real de Imblasco queda como `category`. Si no, cada
  // subcategoría pasa a ser su propia categoría de nivel superior.
  topCategory?: string;
  // Subárboles de Imblasco que no se importan (los productos solo etiquetados ahí se omiten).
  excluir?: string[];
};
const GRUPOS: Grupo[] = [
  { filtro: "Artículos Publicitarios" },
  {
    filtro: "Artículos Premiación",
    topCategory: "Trofeos y Premios",
    excluir: ["Artículos Premiación > Insumos"],
  },
];

type ImblascoCategoria = { id: number; nombre: string };
type ImblascoVariantValue = {
  sku: string;
  nombre: string;
  precio: number | null;
  stock: number | null;
};
type ImblascoVariantGroup = { atributo: string; valores: ImblascoVariantValue[] };
type ImblascoRawProduct = {
  sku: string;
  nombre: string;
  descripcion: string | null;
  foto_principal: string | null;
  url: string | null;
  imagenes: string[];
  categorias: ImblascoCategoria[];
  precio?: number | null;
  stock?: number | null;
  stock_total?: number;
  total_variantes?: number;
  variantes?: ImblascoVariantGroup[];
};
type ImblascoApiResponse = {
  total: number;
  page: number;
  limit: number;
  pages: number;
  productos: ImblascoRawProduct[];
};

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// "Artículos Publicitarios > Botellas-Mugs... > Mugs y Tazones" -> [primer tramo, último tramo]
function splitCategoria(full: string): [string, string] {
  const parts = full.split(">").map((p) => p.trim());
  return [parts[0] ?? full, parts[parts.length - 1] ?? full];
}

// Etiquetas de un producto que pertenecen al grupo y no están excluidas.
function etiquetasDelGrupo(raw: ImblascoRawProduct, grupo: Grupo): string[] {
  return raw.categorias
    .map((c) => c.nombre)
    .filter((n) => n.startsWith(grupo.filtro) && !grupo.excluir?.some((ex) => n.startsWith(ex)));
}

// Imblasco etiqueta cada producto con varias subcategorías a la vez, muchas
// de ellas genéricas (ej. "Accesorios-Herramientas" aparece en casi todo).
// Entre las etiquetas de un producto, nos quedamos con la MENOS frecuente en
// todo el catálogo — es la más específica y la que mejor describe el
// producto, en vez de la primera que aparezca en su lista.
function pickSubcategoria(
  raw: ImblascoRawProduct,
  freq: Map<string, number>,
  grupo: Grupo,
): string {
  const candidates = etiquetasDelGrupo(raw, grupo).map((n) => splitCategoria(n)[1]);
  if (candidates.length === 0) return grupo.filtro;

  return candidates.reduce((best, candidate) => {
    const bestFreq = freq.get(best) ?? Infinity;
    const candidateFreq = freq.get(candidate) ?? Infinity;
    return candidateFreq < bestFreq ? candidate : best;
  });
}

function buildSubcategoriaFrequency(
  productos: ImblascoRawProduct[],
  grupo: Grupo,
): Map<string, number> {
  const freq = new Map<string, number>();
  for (const raw of productos) {
    const seen = new Set<string>();
    for (const n of etiquetasDelGrupo(raw, grupo)) {
      const sub = splitCategoria(n)[1];
      if (seen.has(sub)) continue;
      seen.add(sub);
      freq.set(sub, (freq.get(sub) ?? 0) + 1);
    }
  }
  return freq;
}

function normalize(raw: ImblascoRawProduct, freq: Map<string, number>, grupo: Grupo): Product {
  // Sin `topCategory` en el grupo, cada subcategoría real de Imblasco (Botellas,
  // Llaveros, etc.) pasa a ser su propia categoría de nivel superior, igual que
  // los productos propios. Con `topCategory` (Trofeos y Premios) se agrupan todas.
  const subcategoria = pickSubcategoria(raw, freq, grupo);
  const topCategory = grupo.topCategory ?? subcategoria;
  const category = subcategoria;
  const image = raw.foto_principal ?? raw.imagenes[0] ?? "";
  const description = raw.descripcion ? stripHtml(raw.descripcion) : "";
  const base = {
    id: `imblasco-${raw.sku}`,
    sku: raw.sku,
    name: raw.nombre,
    topCategory,
    category,
    description,
    notes: [],
    image,
    images: raw.imagenes.filter((img) => img !== image),
    source: "imblasco" as const,
  };

  const group = raw.variantes?.[0];
  if (group) {
    return {
      ...base,
      tiers: group.valores.map((v) => ({ label: v.nombre, price: v.precio ?? 0 })),
      tiersLabel: `Variantes disponibles (${group.atributo})`,
    };
  }

  return {
    ...base,
    tiers: [{ label: "Precio", price: raw.precio ?? 0 }],
    tiersLabel: "Precio",
  };
}

async function fetchGrupo(apiKey: string, grupo: Grupo): Promise<Product[]> {
  const url = `${API_BASE}?ruta=productos&limit=0&categoria=${encodeURIComponent(grupo.filtro)}`;
  const res = await fetch(url, {
    headers: { "X-Api-Key": apiKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Imblasco API respondió ${res.status} (${grupo.filtro})`);
  const json = (await res.json()) as ImblascoApiResponse;
  // Si el grupo excluye subárboles, se omiten los productos que solo estaban ahí.
  const productos = grupo.excluir
    ? json.productos.filter((raw) => etiquetasDelGrupo(raw, grupo).length > 0)
    : json.productos;
  const freq = buildSubcategoriaFrequency(productos, grupo);
  return productos.map((raw) => normalize(raw, freq, grupo));
}

async function load(): Promise<Product[]> {
  const apiKey = process.env["IMBLASCO_API_KEY"];
  if (!apiKey) throw new Error("IMBLASCO_API_KEY no está configurada.");

  const porGrupo = await Promise.all(GRUPOS.map((g) => fetchGrupo(apiKey, g)));
  // Un producto puede estar en ambos grupos: gana el primero (orden de GRUPOS).
  const seen = new Set<string>();
  return porGrupo.flat().filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

// Solo servidor: se usa dentro de los server functions de catalog-server.ts.
export const imblasco = createProviderCache({
  name: "Imblasco",
  ttlMs: CACHE_TTL_MS,
  load,
  secrets: ["IMBLASCO_API_KEY"],
});
