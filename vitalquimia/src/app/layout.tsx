import type { Metadata } from "next";
import { Cinzel, Cormorant_Garamond, Jost } from "next/font/google";
import "./globals.css";
import { CatalogProvider } from "@/components/CatalogProvider";
import { CartProvider } from "@/components/cart/CartProvider";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getCatalog } from "@/lib/catalog";

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
});

const jost = Jost({
  variable: "--font-jost",
  subsets: ["latin"],
  weight: ["300", "400", "500"],
});

export const metadata: Metadata = {
  title: {
    default: "Vitalquimia — Perfume Boutique",
    template: "%s · Vitalquimia",
  },
  description:
    "El arte de distribuir esencias globales. Perfumería árabe —Lattafa, Armaf, Afnan, Al Haramain y más— con asesoría personalizada y envío rápido.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const products = await getCatalog();
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className={`${cinzel.variable} ${cormorant.variable} ${jost.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <CatalogProvider products={products}>
        <CartProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <Footer hasKits={products.some((p) => p.category === "Kit")} />
          <CartDrawer />
        </CartProvider>
        </CatalogProvider>
      </body>
    </html>
  );
}
