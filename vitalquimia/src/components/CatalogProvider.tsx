"use client";

import { createContext, useContext } from "react";
import type { Product } from "@/lib/products";

const CatalogContext = createContext<Product[] | null>(null);

/** Makes the catalog loaded on the server available to client components (shop filters, cart). */
export function CatalogProvider({ products, children }: { products: Product[]; children: React.ReactNode }) {
  return <CatalogContext.Provider value={products}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const products = useContext(CatalogContext);
  if (!products) throw new Error("useCatalog must be used inside <CatalogProvider>");
  return products;
}
