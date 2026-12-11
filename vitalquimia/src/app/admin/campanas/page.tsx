import Link from "next/link";
import { Suspense } from "react";
import { requireOperatorInfo } from "@/lib/admin-session";
import { listAdsChanges, type AdsChange } from "@/lib/ads-log";
import { realByCampaign, type RealResult } from "@/lib/ads-attribution";
import { adAccountId, adsEnabled, capiEnabled, catalogId, isRateLimit } from "@/lib/meta";
import { periodRange, PERIODS } from "@/lib/ads-period";
import { getAccount, getAccountTotals, getCampaigns, getDaily, type Campaign, type DayRow, type Metrics } from "@/lib/meta-ads";
import { metaCatalogEnabled } from "@/lib/meta-catalog";
import { listOrdersSince, ordersEnabled } from "@/lib/orders";
import type { Order } from "@/lib/orders-shared";
import { formatPrice } from "@/lib/site";
import { OBJETIVO_LABEL, STATE_LABEL, URL_TAGS } from "@/lib/campaign-draft";
import { draftsEnabled, listDrafts, type DraftRecord } from "@/lib/campaign-drafts";
import { createDraftAction } from "./borradores/actions";
import { AdminHeader } from "../AdminHeader";
import { CampaignBoard, type CampaignRow } from "./CampaignBoard";
import { CopyField } from "./CopyField";
import { SyncCatalog } from "./SyncCatalog";

export const metadata = { title: "Campañas" };



const card = "rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]";
const panelTitle = "t-section text-[0.8rem] sm:text-[0.8rem]";

export default function CampaignsPage({ searchParams }: PageProps<"/admin/campanas">) {
  return (
    <Suspense fallback={<p className="text-stone">Consultando Meta…</p>}>
      <Campaigns searchParams={searchParams} />
    </Suspense>
  );
}


async function Campaigns({ searchParams }: { searchParams: PageProps<"/admin/campanas">["searchParams"] }) {
  const { name, role } = await requireOperatorInfo();
  const header = <AdminHeader title="CAMPAÑAS" current="/admin/campanas" operator={name} />;
  if (role !== "admin") {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">Solo un administrador puede ver y cambiar la pauta.</p>
      </>
    );
  }

  const sp = await searchParams;
  const { dias, since, until } = periodRange(sp.dias);
  // Pedidos desde el inicio del período en Colombia (00:00 = 05:00 UTC).
  const ordersFrom = `${since}T05:00:00.000Z`;

  const [orders, changes, drafts] = await Promise.all([
    ordersEnabled() ? listOrdersSince(ordersFrom).catch(() => [] as Order[]) : Promise.resolve([] as Order[]),
    ordersEnabled() ? listAdsChanges().catch(() => [] as AdsChange[]) : Promise.resolve([] as AdsChange[]),
    draftsEnabled() ? listDrafts().catch(() => [] as DraftRecord[]) : Promise.resolve([] as DraftRecord[]),
  ]);
  const draftByCampaign = new Map(drafts.filter((d) => d.meta.campaignId).map((d) => [d.meta.campaignId!, d.id]));

  let meta: { campaigns: Campaign[]; daily: DayRow[]; totals: Metrics; account: string } | null = null;
  let metaError: string | null = null;
  let metaLimit = false;
  if (adsEnabled()) {
    try {
      const account = await getAccount();
      const [campaigns, daily, totals] = await Promise.all([
        getCampaigns(since, until, account.moneda),
        getDaily(since, until),
        getAccountTotals(since, until),
      ]);
      meta = { campaigns, daily, totals, account: account.nombre };
    } catch (error) {
      metaError = error instanceof Error ? error.message : String(error);
      metaLimit = isRateLimit(error);
    }
  }

  const real = realByCampaign(orders, meta?.campaigns ?? []);
  const totals = meta?.totals ?? null;

  return (
    <>
      {header}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <nav aria-label="Período" className="inline-flex rounded-lg bg-white p-1 shadow-[0_6px_20px_rgba(58,50,45,0.05)] ring-1 ring-ink/[0.06]">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/admin/campanas?dias=${p}`}
              aria-current={p === dias ? "page" : undefined}
              className={`rounded-md px-4 py-1.5 text-[13px] font-semibold transition ${p === dias ? "bg-ink text-shell" : "text-stone hover:text-ink"}`}
            >
              {p === 1 ? "Hoy" : `${p} días`}
            </Link>
          ))}
        </nav>
        <p className="t-note">
          {dias === 1 ? `Hoy, ${until} (hora de Colombia; Meta puede tardar unos minutos)` : `${since} a ${until} (hora de Colombia)`}{meta ? ` · cuenta ${meta.account}` : ""}
        </p>
        {adsEnabled() && (
          <a
            href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${adAccountId().replace("act_", "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="cta-secondary ml-auto h-10 ring-1 ring-ink/10"
          >
            Abrir Administrador de anuncios ↗
          </a>
        )}
      </div>

      {!adsEnabled() && <Setup />}

      {draftsEnabled() && <Drafts drafts={drafts.filter((d) => d.estado !== "publicada" || !d.activadaEn)} />}
      {metaError && metaLimit && (
        <p className="mt-6 rounded-2xl bg-peach px-5 py-4 text-sm text-ink">
          ⏳ Meta pidió una pausa: hubo demasiadas consultas a la cuenta publicitaria en poco tiempo. No es un problema del token ni
          de la cuenta. Espera unos minutos (a veces hasta una hora) y recarga. Mientras tanto puedes operar en el Administrador de anuncios.
        </p>
      )}
      {metaError && !metaLimit && (
        <p className="mt-6 rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-700 ring-1 ring-red-200">
          ✕ No se pudo leer Meta: {metaError}. Revisa el token y la cuenta en{" "}
          <Link href="/admin/estado" className="underline">
            Estado
          </Link>
          .
        </p>
      )}

      {totals && meta && (
        <>
          <h2 className="eyebrow mt-8 text-bronze-deep">Según Meta</h2>
          <ul className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile label="Inversión" value={formatPrice(totals.gasto)} note={`${int(totals.impresiones)} impresiones`} />
            <Tile label="ROAS (Meta)" value={ratio(totals.roas)} note={`${formatPrice(totals.valorCompras)} en compras atribuidas`} />
            <Tile label="CPA (costo por compra)" value={money(totals.cpa)} note={`${int(totals.compras)} compras · ${int(totals.checkouts)} pedidos iniciados`} />
            <Tile label="CPM" value={money(totals.cpm)} note="costo por 1.000 impresiones" />
            <Tile label="CTR (enlace)" value={pct(totals.ctr)} note={`${int(totals.clicsEnlace)} clics a la tienda`} />
            <Tile label="CPC (enlace)" value={money(totals.cpc)} note="costo por visita a la tienda" />
            <Tile label="Conversaciones" value={int(totals.conversaciones)} note="chats iniciados desde anuncios" />
            <Tile label="Frecuencia" value={dec(totals.frecuencia)} note={`veces que cada persona vio un anuncio · ${int(totals.alcance)} personas`} />
          </ul>

          <h2 className="eyebrow mt-8 text-bronze-deep">Según los pedidos de la tienda</h2>
          <ul className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile label="Pedidos desde Meta" value={String(real.total.pedidos)} note="último clic en un anuncio o enlace de Meta" />
            <Tile label="Ventas confirmadas" value={formatPrice(real.total.ventas)} note={`${real.total.vendidos} pedidos confirmados`} />
            <Tile label="ROAS real" value={ratio(totals.gasto ? real.total.ventas / totals.gasto : null)} note="ventas confirmadas ÷ inversión" />
            <Tile label="CPA real" value={money(real.total.vendidos ? totals.gasto / real.total.vendidos : null)} note="inversión ÷ pedidos confirmados" />
          </ul>
          <p className="t-note mt-2">
            Meta cuenta compras por su ventana de atribución (incluye vistas del anuncio); la tienda cuenta solo pedidos que llegaron con un clic
            y que confirmaron. La diferencia es normal: decidan con las dos.
          </p>

          <section className={`${card} mt-6`}>
            <h2 className={panelTitle}>Inversión por día</h2>
            <SpendBars days={meta.daily} />
          </section>

          <section className={`${card} mt-6`}>
            <h2 className={panelTitle}>Campañas</h2>
            <p className="t-note mt-1">
              {meta.campaigns.filter((c) => c.estado === "ACTIVE").length} encendidas de {meta.campaigns.length}. Meta solo muestra un anuncio si
              están encendidos la campaña, su conjunto y el anuncio. Cada interruptor y cada presupuesto se aplica en Meta al instante y queda
              en el registro de abajo.
            </p>
            <CampaignBoard dias={dias} rows={meta.campaigns.map((c) => toRow(c, real.porCampana.get(c.id), draftByCampaign.get(c.id) ?? null))} />
            {real.sinCampana.pedidos > 0 && (
              <p className="t-note mt-3">
                ⚠ {real.sinCampana.pedidos} pedidos llegaron desde Meta sin una campaña reconocible (enlaces de la página o del perfil, o
                anuncios sin los parámetros de URL de abajo).
              </p>
            )}
          </section>

        </>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className={panelTitle}>Catálogo en Meta</h2>
          <p className="t-note mt-1">
            Una sola fuente: el catálogo de la tienda. Cada vez que se guarda un cambio en Catálogo (precio, foto, agotado, visible), la
            tienda se lo envía a Meta por la API; lo que se oculta aquí se quita allá. No hay archivo ni enlace público.
          </p>
          {metaCatalogEnabled() ? (
            <SyncCatalog />
          ) : (
            <p className="mt-3 text-sm text-ink/85">
              ⚠ Falta <code>META_CATALOG_ID</code> (Commerce Manager → Configuración del catálogo) y que el usuario del sistema tenga el catálogo
              asignado.
            </p>
          )}
          {catalogId() && (
            <a
              href={`https://business.facebook.com/commerce/catalogs/${catalogId()}/products`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block text-sm font-semibold text-bronze-deep underline"
            >
              Abrir el catálogo en Commerce Manager ↗
            </a>
          )}
          <p className="t-note mt-3">
            Para armar conjuntos de productos: custom_label_0 = para quién, 1 = presentación, 2 = rango de precio, 3 = nuevo, 4 = casa.
          </p>
        </section>

        <section className={card}>
          <h2 className={panelTitle}>Medición</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Píxel en la tienda" value="✓ Activo en producción" />
            <Row label="API de Conversiones (compras confirmadas)" value={capiEnabled() ? "✓ Conectada" : "✕ Falta META_CAPI_TOKEN"} />
            <Row label="Panel de campañas" value={adsEnabled() ? "✓ Conectado" : "✕ Falta el token de Marketing"} />
          </dl>
          <p className="mt-4 text-sm text-ink/80">
            Pega esto en cada anuncio (Anuncio → Destino → <strong>Parámetros de URL</strong>) para que la tienda sepa de qué campaña viene
            cada pedido:
          </p>
          <CopyField label="Parámetros de URL" value={URL_TAGS} />
          <p className="t-note mt-3">
            Nombres de campaña sugeridos: <code>OBJETIVO_PÚBLICO_OFERTA_AAAAMM</code>, p. ej. <code>VENTAS_DAMA_COFRES_202612</code>.
          </p>
        </section>
      </div>

      {changes.length > 0 && (
        <section className={`${card} mt-6`}>
          <h2 className={panelTitle}>Registro de cambios</h2>
          <ul className="mt-3 divide-y divide-ink/[0.06] text-sm">
            {changes.map((c) => (
              <li key={c.creado + c.campana} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <strong className="text-ink">{c.campana}</strong> — {c.detalle}
                </span>
                <span className="t-note">
                  {c.por} · {dateTime.format(new Date(c.creado))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Borradores de campaña (spec 003): se arman aquí, se publican en pausa y se activan con confirmación. */
function Drafts({ drafts }: { drafts: DraftRecord[] }) {
  return (
    <section className={`${card} mt-6`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={panelTitle}>Borradores de campaña</h2>
        <form action={createDraftAction} className="ml-auto">
          <button type="submit" className="cta-primary h-10">
            ＋ Nueva campaña
          </button>
        </form>
      </div>
      <p className="t-note mt-1">
        Se arman en la tienda con productos del catálogo, se revisan (stock, foto, parámetros de URL) y se publican en Meta en pausa. Nada
        gasta hasta que la actives.
      </p>
      {drafts.length === 0 ? (
        <p className="t-note mt-3">No hay borradores pendientes.</p>
      ) : (
        <ul className="mt-3 divide-y divide-ink/[0.06] text-sm">
          {drafts.map((d) => {
            const st = STATE_LABEL[d.estado];
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
                <Link href={`/admin/campanas/borradores/${d.id}`} className="t-name text-[13px] underline decoration-dotted underline-offset-4">
                  {d.datos.nombre || "Sin nombre"}
                </Link>
                <span className="inline-flex items-center gap-1 rounded-md bg-linen px-2 py-0.5 text-[12px] font-semibold text-ink">
                  <span aria-hidden>{st.icon}</span> {st.word}
                </span>
                <span className="t-note">
                  {OBJETIVO_LABEL[d.datos.objetivo].split(" (")[0]} · {formatPrice(d.datos.presupuestoDiario)}/día · {d.datos.skus.length} productos
                </span>
                <span className="t-note ml-auto">
                  {d.actualizadoPor} · {dateTime.format(new Date(d.actualizado))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function toRow(c: Campaign, r: RealResult | undefined, desdeTienda: string | null): CampaignRow {
  const m = c.metricas;
  const realRoas = r && m.gasto ? r.ventas / m.gasto : null;
  return {
    id: c.id,
    nombre: c.nombre,
    estado: c.estado,
    estadoReal: c.estadoReal,
    objetivo: c.objetivo,
    presupuestoDiario: c.presupuestoDiario,
    presupuestoTotal: c.presupuestoTotal,
    gasto: m.gasto,
    cpm: m.cpm,
    frecuencia: m.frecuencia,
    ctr: m.ctr,
    cpc: m.cpc,
    compras: m.compras,
    cpa: m.cpa,
    roas: m.roas,
    pedidosReales: r?.vendidos ?? 0,
    ventasReales: r?.ventas ?? 0,
    roasReal: realRoas,
    desdeTienda,
    estructura: c.estructura,
  };
}

const int = (n: number) => Math.round(n).toLocaleString("es-CO");
const dec = (n: number | null) => (n === null ? "—" : n.toLocaleString("es-CO", { maximumFractionDigits: 2 }));
const money = (n: number | null) => (n === null ? "—" : formatPrice(Math.round(n)));
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`);
const ratio = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })}×`);
const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <li className={card}>
      <p className="t-kicker">{label}</p>
      <p className="t-display mt-2 text-2xl tabular-nums sm:text-3xl">{value}</p>
      {note && <p className="t-note mt-1">{note}</p>}
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-ink/[0.06] pb-2 last:border-0">
      <dt className="text-ink/80">{label}</dt>
      <dd className="t-price text-right text-ink">{value}</dd>
    </div>
  );
}

const dayLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtDay = (d: string) => dayLabel.format(new Date(`${d}T12:00:00Z`));

/** Inversión por día: una sola serie (sin leyenda), valor y compras al pasar el mouse o con el teclado. */
function SpendBars({ days }: { days: DayRow[] }) {
  const max = Math.max(...days.map((d) => d.gasto), 0);
  if (!max) return <p className="t-note mt-3">Sin inversión en este período.</p>;
  return (
    <div className="relative mt-4">
      <span className="t-note absolute -top-1 left-0">{formatPrice(Math.round(max))}</span>
      <div className="flex h-40 items-end gap-[2px] border-b border-ink/15 pt-5" role="img" aria-label="Inversión diaria en Meta">
        {days.map((d) => (
          <div key={d.dia} tabIndex={0} className="group relative flex h-full flex-1 items-end focus:outline-none">
            <div
              className="w-full rounded-t-[4px] bg-bronze transition-opacity group-hover:opacity-80 group-focus:opacity-80"
              style={{ height: d.gasto ? `${Math.max(2, (d.gasto / max) * 100)}%` : "2px", opacity: d.gasto ? undefined : 0.25 }}
            />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] text-shell shadow-lg group-hover:block group-focus:block">
              {fmtDay(d.dia)}: {formatPrice(Math.round(d.gasto))} · {int(d.compras)} compras
            </span>
          </div>
        ))}
      </div>
      <div className="t-note mt-1 flex justify-between">
        <span>{fmtDay(days[0].dia)}</span>
        <span>{fmtDay(days[days.length - 1].dia)}</span>
      </div>
    </div>
  );
}

function Setup() {
  const missing = [
    !process.env.META_ADS_TOKEN && "META_ADS_TOKEN",
    !process.env.META_AD_ACCOUNT_ID && "META_AD_ACCOUNT_ID",
  ].filter(Boolean);
  return (
    <section className="soft-panel mt-6 rounded-2xl px-5 py-5 text-sm text-ink/85">
      <p className="font-semibold text-ink">⚠ Falta conectar la cuenta publicitaria</p>
      <p className="mt-2">
        Define en Vercel (y en <code>.env.local</code> para probar) : {missing.map((m) => <code key={String(m)} className="mr-2">{m}</code>)}
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>Business Manager → Usuarios del sistema → «Tienda Vitalquimia» (Administrador) con la cuenta publicitaria, la página, el píxel y el catálogo asignados.</li>
        <li>Generar token sin vencimiento con ads_management, ads_read, business_management y catalog_management.</li>
        <li>META_AD_ACCOUNT_ID = act_ + el número de la cuenta (arriba a la izquierda en el Administrador de anuncios).</li>
      </ol>
    </section>
  );
}
