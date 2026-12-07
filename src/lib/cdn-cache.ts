// Header de caché para las páginas que dependen de las APIs de proveedores
// (Imblasco, Stocksur, Zecat). El CDN de Vercel guarda la página ya armada:
// - s-maxage=1800: durante 30 min se sirve directo desde el CDN, sin tocar el servidor.
// - stale-while-revalidate=86400: pasado eso, se sigue sirviendo la copia guardada
//   (hasta 1 día) mientras Vercel la vuelve a armar en segundo plano. Así ningún
//   visitante espera a que respondan las APIs.
// - max-age=0: el navegador no guarda copia propia; siempre le pregunta al CDN.
export const catalogCacheHeaders = () => ({
  "Cache-Control": "public, max-age=0, s-maxage=1800, stale-while-revalidate=86400",
});
