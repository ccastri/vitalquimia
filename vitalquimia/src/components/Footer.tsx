import Link from "next/link";
import { Monogram } from "@/components/brand";
import { NewsletterForm } from "@/components/NewsletterForm";
import { site } from "@/lib/site";

export function Footer({ hasKits = true }: { hasKits?: boolean }) {
  return (
    <footer className="mt-24 bg-ink text-cream">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 md:grid-cols-12 lg:px-10">
        <div className="md:col-span-5">
          <div className="flex items-center gap-3">
            <Monogram className="h-10 w-10 text-gold" />
            <span className="font-display text-xl tracking-[0.16em]">VITALQUIMIA</span>
          </div>
          <p className="mt-4 max-w-sm font-serif text-xl italic text-sand">{site.tagline}.</p>
          <div className="mt-8 max-w-sm">
            <p className="eyebrow text-gold">Novedades y lanzamientos</p>
            <NewsletterForm />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
          <div>
            <p className="eyebrow text-gold">Tienda</p>
            <ul className="mt-4 space-y-3 text-sm text-sand">
              <li><Link href="/tienda" className="hover:text-cream">Todos los perfumes</Link></li>
              {hasKits ? <li><Link href="/tienda?c=Kit" className="hover:text-cream">Kits de regalo</Link></li> : null}
              <li><Link href="/carrito" className="hover:text-cream">Tu bolsa</Link></li>
            </ul>
          </div>
          <div>
            <p className="eyebrow text-gold">Ayuda</p>
            <ul className="mt-4 space-y-3 text-sm text-sand">
              <li><Link href="/#asesoria" className="hover:text-cream">Asesoría personalizada</Link></li>
              <li><span>Envíos y devoluciones</span></li>
              <li><span>Preguntas frecuentes</span></li>
            </ul>
          </div>
          <div>
            <p className="eyebrow text-gold">Contacto</p>
            <ul className="mt-4 space-y-3 text-sm text-sand">
              <li><span>[WhatsApp]</span></li>
              <li><span>[Correo]</span></li>
              <li><span>[Instagram]</span></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-4 py-6 text-xs text-sand/80 sm:px-6 lg:px-10">
          © 2026 Vitalquimia. Las marcas mencionadas pertenecen a sus respectivos propietarios.
        </p>
      </div>
    </footer>
  );
}
