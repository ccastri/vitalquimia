import type { Metadata } from "next";
import { site, whatsappLink } from "@/lib/site";

export const metadata: Metadata = {
  title: "Política de privacidad y tratamiento de datos",
  description: `Cómo ${site.name} recoge, usa y protege tus datos personales (Ley 1581 de 2012).`,
};

// Fecha de la última actualización de este texto. Cámbiela cuando cambie la política.
const UPDATED = "10 de diciembre de 2026";

export default function PrivacyPage() {
  const retention = Math.max(90, Number(process.env.RETENCION_DIAS) || 730);
  const contact = whatsappLink(`Hola ${site.name}, quiero consultar o borrar mis datos personales.`);
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <p className="t-kicker">Legal</p>
      <h1 className="t-display mt-3 text-[2rem] sm:text-4xl">Política de privacidad y tratamiento de datos</h1>
      <p className="t-note mt-2">Última actualización: {UPDATED}</p>

      <div className="mt-8 space-y-6 text-[15px] leading-relaxed text-ink/85 [&_h2]:mt-8 [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc">
        <p>
          {site.name} es responsable del tratamiento de los datos personales que recibe a través de esta tienda, conforme a la Ley 1581 de
          2012 y el Decreto 1377 de 2013 de Colombia.
        </p>

        <h2>Qué datos recogemos</h2>
        <ul>
          <li>Al hacer un pedido: nombre, celular, departamento, ciudad, dirección, barrio y las notas que escribas.</li>
          <li>Al navegar: páginas visitadas, productos vistos o agregados a la bolsa, tipo de dispositivo y navegador, dirección IP y cookies.</li>
          <li>Si llegas desde un anuncio o enlace: la campaña de origen (parámetros UTM e identificador de clic).</li>
        </ul>

        <h2>Para qué los usamos</h2>
        <ul>
          <li>Confirmar, despachar y entregar tu pedido, y comunicarnos contigo por WhatsApp sobre él.</li>
          <li>Atender tus preguntas y solicitudes.</li>
          <li>Medir qué anuncios y campañas funcionan y mostrar publicidad más relevante.</li>
        </ul>

        <h2>Herramientas de medición y publicidad</h2>
        <p>
          Usamos el Píxel y la API de Conversiones de Meta (Facebook e Instagram). Cuando confirmamos un pedido enviamos a Meta el valor de la
          compra, los productos y, cifrados de forma irreversible (SHA-256), tu celular, nombre, ciudad y departamento, solo para medir los
          resultados de los anuncios. Meta trata esa información según su propia política de datos. Puedes limitar la publicidad
          personalizada en la configuración de anuncios de tu cuenta de Facebook o Instagram, o bloqueando las cookies en tu navegador.
        </p>

        <h2>Cuánto tiempo los guardamos</h2>
        <p>
          Los datos de contacto y entrega de un pedido terminado se borran automáticamente {retention} días después de creado el pedido. Se
          conservan sin datos personales el número del pedido, los productos, el valor y la ciudad, para la contabilidad.
        </p>

        <h2>Tus derechos</h2>
        <p>
          Puedes conocer, actualizar, rectificar y pedir que borremos tus datos, revocar esta autorización y presentar quejas ante la
          Superintendencia de Industria y Comercio. Para ejercerlos escríbenos por{" "}
          <a href={contact} target="_blank" rel="noopener noreferrer" className="font-semibold text-bronze-deep underline">
            WhatsApp
          </a>
          {site.email ? (
            <>
              {" "}
              o a{" "}
              <a href={`mailto:${site.email}`} className="font-semibold text-bronze-deep underline">
                {site.email}
              </a>
            </>
          ) : null}
          . Respondemos consultas en máximo 10 días hábiles y reclamos en máximo 15 días hábiles.
        </p>

        <h2>Seguridad</h2>
        <p>
          Los pedidos se guardan en servidores con acceso restringido al equipo de la tienda. No vendemos ni compartimos tus datos con
          terceros distintos de los necesarios para entregar tu pedido (transportadora) y para la medición descrita arriba.
        </p>
      </div>
    </article>
  );
}
