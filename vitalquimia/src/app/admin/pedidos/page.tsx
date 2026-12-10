import Link from "next/link";
import { Suspense } from "react";
import { requireOperator } from "@/lib/admin-session";
import { listOrders, ordersEnabled } from "@/lib/orders";
import { logout } from "../actions";
import { OrdersBoard } from "./OrdersBoard";

export default function OrdersPage() {
  return (
    <Suspense fallback={<p className="text-stone">Cargando pedidos…</p>}>
      <Orders />
    </Suspense>
  );
}

async function Orders() {
  const operator = await requireOperator();

  let body: React.ReactNode;
  if (!ordersEnabled()) {
    body = (
      <Notice>
        La tabla de pedidos no está configurada. Crea la tabla con <code>terraform apply</code> (carpeta infra) y define{" "}
        <code>PEDIDOS_TABLE</code> en <code>.env.local</code> y en Vercel; luego vuelve a desplegar.
      </Notice>
    );
  } else {
    let orders: Awaited<ReturnType<typeof listOrders>> = [];
    let failure = "";
    try {
      orders = await listOrders();
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (!failure) body = <OrdersBoard initialOrders={orders} />;
    else {
      body = (
        <Notice>
          No se pudieron leer los pedidos: {failure}. En local suele ser la
          sesión de AWS vencida (<code>aws sso login</code>); en Vercel, el rol <code>AWS_ROLE_ARN</code> o sus permisos
          sobre la tabla.
        </Notice>
      );
    }
  }

  return (
    <>
      <div className="soft-panel flex flex-wrap items-end justify-between gap-4 rounded-[2rem] px-5 py-7 sm:px-8">
        <div>
          <p className="eyebrow text-bronze-deep">Panel de operadores</p>
          <h1 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak sm:text-4xl">PEDIDOS</h1>
        </div>
        <form action={logout} className="flex items-center gap-3 text-sm text-stone">
          <Link href="/admin" className="cta-secondary h-10">
            Catálogo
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
