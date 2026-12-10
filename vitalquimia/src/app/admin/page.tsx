import Link from "next/link";
import { Suspense } from "react";
import { requireOperator } from "@/lib/admin-session";
import { readCatalog, s3Enabled } from "@/lib/s3";
import { logout } from "./actions";
import { CatalogEditor } from "./CatalogEditor";

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="text-stone">Cargando panel…</p>}>
      <AdminCatalog />
    </Suspense>
  );
}

async function AdminCatalog() {
  const operator = await requireOperator();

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
      <CatalogEditor initialRows={catalog.data.rows} />
    ) : (
      <Notice>
        El catálogo todavía no está en S3. Ejecuta <code>pnpm migrar</code> para cargar el Excel y las fotos.
      </Notice>
    );
  }

  return (
    <>
      <div className="soft-panel flex flex-wrap items-end justify-between gap-4 rounded-[2rem] px-5 py-7 sm:px-8">
        <div>
          <p className="eyebrow text-bronze-deep">Panel de operadores</p>
          <h1 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak sm:text-4xl">CATÁLOGO</h1>
        </div>
        <form action={logout} className="flex items-center gap-3 text-sm text-stone">
          <Link href="/admin/pedidos" className="cta-secondary h-10">
            Pedidos
          </Link>
          <span>
            Sesión: <strong className="text-oak">{operator}</strong>
          </span>
          <button type="submit" className="cta-secondary h-10">
            Salir
          </button>
        </form>
      </div>
      <div className="mt-8">{body}</div>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="soft-panel rounded-2xl px-5 py-4 text-stone">{children}</p>;
}
