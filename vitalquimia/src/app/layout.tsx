import type { Metadata } from "next";
import { Cinzel, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { CatalogProvider } from "@/components/CatalogProvider";
import { CartProvider } from "@/components/cart/CartProvider";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { Toast } from "@/components/cart/Toast";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppFloat } from "@/components/WhatsAppFloat";
import { site } from "@/lib/site";
import Script from "next/script";
import { getCatalog } from "@/lib/catalog";
import { AttributionCapture } from "@/components/AttributionCapture";

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: {
    default: "Vitalquimia — Perfume Boutique",
    template: "%s · Vitalquimia",
  },
  description:
    "El arte de distribuir esencias globales. Perfumes importados —Lattafa, Armaf, Afnan, Al Haramain y muchas casas más— con asesoría personalizada y envío rápido.",
  // Verificación del dominio en el Business Manager de Meta (Seguridad de la marca → Dominios → Etiqueta meta).
  ...(process.env.META_DOMAIN_VERIFICATION
    ? { other: { "facebook-domain-verification": process.env.META_DOMAIN_VERIFICATION } }
    : {}),
};

// Medición para pauta: defina estas variables en Vercel para activar GTM (GA4) y el Píxel de Meta.
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;
// El Píxel queda activo solo en producción (o si se define la variable), para no contar visitas de prueba.
const PIXEL_ID =
  process.env.NEXT_PUBLIC_META_PIXEL_ID || (process.env.VERCEL_ENV === "production" ? site.metaPixelId : undefined);

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const products = await getCatalog();
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className={`${cinzel.variable} ${jakarta.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {GTM_ID ? (
          <Script id="gtm" strategy="afterInteractive">
            {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
          </Script>
        ) : null}
        {PIXEL_ID ? (
          <Script id="meta-pixel" strategy="afterInteractive">
            {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${PIXEL_ID}');fbq('track','PageView');`}
          </Script>
        ) : null}
        {PIXEL_ID ? (
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`} />
          </noscript>
        ) : null}
        <AttributionCapture />
        <CatalogProvider products={products}>
        <CartProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
          <CartDrawer />
          <WhatsAppFloat />
          <Toast />
        </CartProvider>
        </CatalogProvider>
      </body>
    </html>
  );
}
