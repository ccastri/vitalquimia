import { Suspense } from "react";
import { requireOperatorInfo } from "@/lib/admin-session";
import { listCatalogChanges, rowLabel } from "@/lib/catalog-log";
import { pendingSuggestions } from "@/lib/price-suggestions";
import { ordersEnabled } from "@/lib/orders";
import { readCatalog, s3Enabled } from "@/lib/s3";
import { AdminHeader } from "./AdminHeader";
import { CatalogEditor } from "./CatalogEditor";
import { PriceSuggestions } from "./PriceSuggestions";

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="text-stone">Cargando panel…</p>}>
      <AdminCatalog />
    </Suspense>
  );
}

async function AdminCatalog() {
  const { name: operator, role } = await requireOperatorInfo();

  let body: React.ReactNode;
  if (!s3Enabled()) {
    body = <Notice>S3 no está configurado. Define S3_BUCKET, S3_PUBLIC_URL y las credenciales de AWS (ver README).</Notice>;
  } else {
    let catalog: Awaited<ReturnType<typeof readCatalog>> = null;
    let failure = "";
    try {
      catalog = await readCatalog();
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    body = failure ? (
      <Notice>
        No se pudo leer el catálogo en S3: {failure}. En local suele ser la sesión de AWS vencida (
        <code>aws sso login</code>); en Vercel, el rol <code>AWS_ROLE_ARN</code> o los permisos del bucket.
      </Notice>
    ) : catalog ? (
      <>
        {role === "admin" && (
          <PriceSuggestions
            items={pendingSuggestions(catalog.data.rows, catalog.data.sugeridos).map(({ key, s, row }) => ({
              key,
              label: rowLabel(row),
              casa: row.casa,
              costo: Number(row.costo) || 0,
              precio: Number(row.precio) || 0,
              sugerido: s.precio,
              nombreLista: s.nombreLista,
              archivo: s.archivo,
              cargado: s.cargado,
              por: s.por,
            }))}
          />
        )}
        <CatalogEditor initialRows={catalog.data.rows} canEdit={role === "admin"} />
      </>
    ) : (
      <Notice>
        El catálogo todavía no está en S3. Ejecuta <code>pnpm migrar</code> para cargar el Excel y las fotos.
      </Notice>
    );
  }

  return (
    <>
      <AdminHeader title="CATÁLOGO" current="/admin" operator={operator} />
      {role !== "admin" && (
        <p className="mt-6 rounded-xl bg-peach px-5 py-3 text-sm text-ink">
          <strong>Solo lectura.</strong> Tu usuario es de rol operador: puedes ver el catálogo, pero los cambios de precios,
          fotos y productos los hace un administrador.
        </p>
      )}
      <div className="mt-8">{body}</div>
      {ordersEnabled() && (
        <Suspense fallback={null}>
          <ChangeLog />
        </Suspense>
      )}
    </>
  );
}

/** Últimos cambios del catálogo: quién cambió qué precio, foto o estado, y cuándo. */
async function ChangeLog() {
  let changes: Awaited<ReturnType<typeof listCatalogChanges>> = [];
  try {
    changes = await listCatalogChanges(30);
  } catch (error) {
    console.error("[catalogo] No se pudo leer el historial:", error);
    return null;
  }
  const fmt = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="mt-12">
      <h2 className="t-section">Historial de cambios</h2>
      <p className="t-note mt-1">Los 30 más recientes. Se guardan 2 años.</p>
      {changes.length ? (
        <ol className="mt-4 divide-y divide-ink/[0.06] rounded-xl border border-ink/[0.06] bg-white px-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
          {changes.map((c, i) => (
            <li key={`${c.creado}-${i}`} className="py-3 text-sm">
              <p>
                <strong className="t-name">{c.titulo}</strong>
                <span className="t-note">
                  {" "}
                  · {fmt.format(new Date(c.creado))} · por {c.por}
                </span>
              </p>
              <details className="t-note mt-0.5" open={c.detalle.length <= 3}>
                <summary className="cursor-pointer">{c.detalle.length === 1 ? c.detalle[0] : `${c.detalle.length} cambios`}</summary>
                {c.detalle.length > 1 && (
                  <ul className="mt-1 space-y-0.5">
                    {c.detalle.map((d, j) => (
                      <li key={j}>{d}</li>
                    ))}
                  </ul>
                )}
              </details>
            </li>
          ))}
        </ol>
      ) : (
        <p className="t-note mt-4">Todavía no hay cambios registrados. Desde ahora, cada guardado queda aquí.</p>
      )}
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="soft-panel rounded-2xl px-5 py-4 text-stone">{children}</p>;
}
