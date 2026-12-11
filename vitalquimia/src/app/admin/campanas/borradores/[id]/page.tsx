import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireOperatorInfo } from "@/lib/admin-session";
import { breakEvenRoas, maxDailyBudget, STATE_LABEL } from "@/lib/campaign-draft";
import { draftsEnabled, getDraft, isDraftId } from "@/lib/campaign-drafts";
import { adAccountId, adsWriteAllowed } from "@/lib/meta";
import { reviewWithServerData } from "@/lib/meta-publish";
import { AdminHeader } from "../../../AdminHeader";
import { DraftEditor, type ProductOption } from "./DraftEditor";

export const metadata = { title: "Borrador de campaña" };

export default function DraftPage({ params }: PageProps<"/admin/campanas/borradores/[id]">) {
  return (
    <Suspense fallback={<p className="text-stone">Cargando el borrador…</p>}>
      <Draft params={params} />
    </Suspense>
  );
}

async function Draft({ params }: { params: PageProps<"/admin/campanas/borradores/[id]">["params"] }) {
  const { name, role } = await requireOperatorInfo();
  const header = <AdminHeader title="CAMPAÑAS" current="/admin/campanas" operator={name} />;
  if (role !== "admin") {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">Solo un administrador puede armar campañas.</p>
      </>
    );
  }
  const { id } = await params;
  if (!draftsEnabled() || !isDraftId(id)) notFound();
  const draft = await getDraft(id);
  if (!draft || draft.estado === "descartada") notFound();

  const { items, catalog } = await reviewWithServerData(draft.datos);
  const products: ProductOption[] = [...catalog.entries.values()]
    .map((e) => ({
      sku: e.sku,
      nombre: e.nombre,
      precio: e.precio,
      foto: e.foto ?? null,
      agotado: e.agotado,
      unidades: catalog.units ? (catalog.units.get(e.sku) ?? null) : null,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const margen = Number(process.env.META_MARGEN_BRUTO);
  const st = STATE_LABEL[draft.estado];
  const account = adAccountId().replace("act_", "");

  return (
    <>
      {header}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link href="/admin/campanas" className="text-sm font-semibold text-bronze-deep underline">
          ← Campañas
        </Link>
        <span className="inline-flex items-center gap-1 rounded-md bg-linen px-2 py-0.5 text-[12px] font-semibold text-ink">
          <span aria-hidden>{st.icon}</span> {st.word}
        </span>
        <span className="t-note">
          Creado por {draft.autor} · última edición de {draft.actualizadoPor}
        </span>
        {draft.meta.campaignId && account && (
          <a
            href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account}&selected_campaign_ids=${draft.meta.campaignId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="cta-secondary ml-auto h-10 ring-1 ring-ink/10"
          >
            Ver en el Administrador de anuncios ↗
          </a>
        )}
      </div>
      <DraftEditor
        id={draft.id}
        version={draft.version}
        estado={draft.estado}
        datos={draft.datos}
        error={draft.error ?? null}
        activada={Boolean(draft.activadaEn)}
        products={products}
        initialReview={items}
        maxDaily={maxDailyBudget()}
        roasEquilibrio={breakEvenRoas(Number.isFinite(margen) ? margen : null)}
        simulacion={!adsWriteAllowed()}
      />
    </>
  );
}
