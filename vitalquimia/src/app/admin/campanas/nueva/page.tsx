import Link from "next/link";
import { Suspense } from "react";
import { requireOperatorInfo } from "@/lib/admin-session";
import { AdminHeader } from "../../AdminHeader";
import { createDraftAction } from "../borradores/actions";

export const metadata = { title: "Nueva campaña" };

/** Crear el borrador es una acción (POST), no una visita: abrir esta página no escribe nada. */
export default function NewCampaignPage() {
  return (
    <Suspense fallback={<p className="text-stone">Cargando…</p>}>
      <NewCampaign />
    </Suspense>
  );
}

async function NewCampaign() {
  const { name, role } = await requireOperatorInfo();
  return (
    <>
      <AdminHeader title="CAMPAÑAS" current="/admin/campanas" operator={name} />
      {role !== "admin" ? (
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">Solo un administrador puede armar campañas.</p>
      ) : (
        <section className="soft-panel mt-8 max-w-xl rounded-2xl px-5 py-5 text-sm text-ink/85">
          <p className="font-semibold text-ink">Nueva campaña</p>
          <p className="mt-2">
            Se crea un borrador en la tienda. Nada llega a Meta hasta que pulses «Publicar en pausa», y nada gasta hasta que la actives.
          </p>
          <form action={createDraftAction} className="mt-4 flex gap-3">
            <button type="submit" className="cta-primary h-10">
              Crear borrador
            </button>
            <Link href="/admin/campanas" className="cta-secondary h-10 ring-1 ring-ink/10">
              Cancelar
            </Link>
          </form>
        </section>
      )}
    </>
  );
}
