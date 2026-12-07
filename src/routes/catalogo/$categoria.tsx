import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { getCategoryPage } from "@/lib/catalog-server";
import { Navbar } from "@/components/site/Navbar";
import { CatalogCategory } from "@/components/site/CatalogCategory";
import { Footer } from "@/components/site/Footer";
import { WhatsappFab } from "@/components/site/WhatsappFab";
import { siteConfig } from "@/lib/site-config";
import { catalogCacheHeaders } from "@/lib/cdn-cache";

export const Route = createFileRoute("/catalogo/$categoria")({
  validateSearch: z.object({
    q: z.string().optional(),
  }),
  loader: async ({ params }) => {
    const page = await getCategoryPage({ data: { slug: params.categoria } });
    if (!page) throw notFound();
    return page;
  },
  headers: catalogCacheHeaders,
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { categoryName } = loaderData;
    const title = `${categoryName} | Catálogo | ${siteConfig.name}`;
    const description = `Catálogo de ${categoryName.toLowerCase()} personalizados con tu logo. Cotiza directo por WhatsApp.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: CatalogCategoryPage,
});

function CatalogCategoryPage() {
  const { categoryName, categoryProducts, topCategories } = Route.useLoaderData();

  return (
    <>
      <Navbar />
      <main className="pt-8 lg:pt-10">
        <CatalogCategory
          categoryName={categoryName}
          products={categoryProducts}
          topCategories={topCategories}
        />
      </main>
      <Footer />
      <WhatsappFab />
    </>
  );
}
