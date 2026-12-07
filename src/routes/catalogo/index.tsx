import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Navbar } from "@/components/site/Navbar";
import { CatalogHome } from "@/components/site/CatalogHome";
import { Footer } from "@/components/site/Footer";
import { WhatsappFab } from "@/components/site/WhatsappFab";
import { siteConfig } from "@/lib/site-config";
import { getCatalogHome } from "@/lib/catalog-server";
import { catalogCacheHeaders } from "@/lib/cdn-cache";

const title = `Catálogo de merchandising corporativo | ${siteConfig.name}`;
const description =
  "Catálogo completo de merchandising corporativo con precios reales por cantidad: lanyards, tazones, botellas, vestuario y más de 150 productos personalizables con tu logo.";

export const Route = createFileRoute("/catalogo/")({
  validateSearch: z.object({
    q: z.string().optional(),
  }),
  // La búsqueda se resuelve en el servidor: el navegador recibe solo las categorías
  // y, si hay ?q=, los resultados (no el catálogo completo).
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ deps }) => getCatalogHome({ data: { q: deps.q } }),
  headers: catalogCacheHeaders,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${siteConfig.url}/catalogo` },
    ],
    links: [{ rel: "canonical", href: `${siteConfig.url}/catalogo` }],
  }),
  component: CatalogoPage,
});

function CatalogoPage() {
  const { topCategories, results, totalResults } = Route.useLoaderData();

  return (
    <>
      <Navbar />
      <main className="pt-8 lg:pt-10">
        <CatalogHome topCategories={topCategories} results={results} totalResults={totalResults} />
      </main>
      <Footer />
      <WhatsappFab />
    </>
  );
}
