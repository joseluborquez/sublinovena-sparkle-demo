// Caché en memoria compartido por los proveedores externos (Imblasco, Stocksur, Zecat).
// Solo se usa en el servidor. Además de cachear, guarda el estado de cada proveedor
// (cuántos productos, desde cuándo, último error) para /api/estado-proveedores.
import type { Product } from "@/data/products";

export type ProviderStatus = {
  proveedor: string;
  productos: number;
  actualizadoEn: string | null;
  ultimoError: { mensaje: string; en: string } | null;
};

export type ProviderCache = {
  get: () => Promise<Product[]>;
  status: () => ProviderStatus;
};

export function createProviderCache({
  name,
  ttlMs,
  load,
  secrets = [],
}: {
  name: string;
  ttlMs: number;
  // Hace el fetch real; si falla, debe lanzar un error.
  load: () => Promise<Product[]>;
  // Variables de entorno cuyo valor se borra de los mensajes de error (tokens en URLs).
  secrets?: string[];
}): ProviderCache {
  let cache: { data: Product[]; fetchedAt: number } | null = null;
  let inflight: Promise<Product[]> | null = null;
  let lastError: { mensaje: string; en: string } | null = null;

  function redact(message: string): string {
    return secrets.reduce((msg, key) => {
      const value = process.env[key];
      return value ? msg.split(value).join("***") : msg;
    }, message);
  }

  // Si ya hay un fetch en curso, se reutiliza en vez de disparar otro en paralelo.
  // Si falla, se sigue sirviendo lo último que haya en caché.
  function refresh(): Promise<Product[]> {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const data = await load();
        cache = { data, fetchedAt: Date.now() };
        lastError = null;
        return data;
      } catch (error) {
        const mensaje = redact(error instanceof Error ? error.message : "error desconocido");
        lastError = { mensaje, en: new Date().toISOString() };
        console.error(`Error consultando la API de ${name}: ${mensaje}`);
        return cache?.data ?? [];
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  // Precalienta el caché apenas arranca el servidor.
  void refresh();

  return {
    async get() {
      // Nunca se ha traído nada: hay que esperar el fetch.
      if (!cache) return refresh();
      // Caché vencido: se sirve lo que hay y se refresca en segundo plano.
      if (Date.now() - cache.fetchedAt >= ttlMs) void refresh();
      return cache.data;
    },
    status() {
      return {
        proveedor: name,
        productos: cache?.data.length ?? 0,
        actualizadoEn: cache ? new Date(cache.fetchedAt).toISOString() : null,
        ultimoError: lastError,
      };
    },
  };
}
