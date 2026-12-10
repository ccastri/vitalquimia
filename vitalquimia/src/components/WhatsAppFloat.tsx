"use client";

import { usePathname } from "next/navigation";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { track } from "@/lib/analytics";
import { whatsappLink } from "@/lib/site";

/** Botón flotante de WhatsApp: el canal de venta principal siempre a un toque. */
export function WhatsAppFloat() {
  const path = usePathname();
  // La ficha de producto ya tiene WhatsApp en su barra de compra.
  if (path.startsWith("/admin") || path.startsWith("/producto") || path.startsWith("/carrito")) return null;
  return (
    <a
      href={whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.")}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => track("generate_lead", { method: "whatsapp_float", page: path })}
      className="group fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2 rounded-full bg-[#1f7a4d] pl-4 pr-4 text-white shadow-[0_14px_34px_rgba(31,122,77,0.4)] transition hover:-translate-y-0.5 sm:pr-5"
      aria-label="Escríbenos por WhatsApp"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden text-sm font-semibold sm:inline">¿Te asesoramos?</span>
    </a>
  );
}
