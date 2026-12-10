import { Suspense } from "react";
import { requireOperator } from "@/lib/admin-session";
import { listOrdersPage, ordersEnabled } from "@/lib/orders";
import { AdminHeader } from "../AdminHeader";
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
    let page: Awaited<ReturnType<typeof listOrdersPage>> = { orders: [], next: null };
    let failure = "";
    try {
      page = await listOrdersPage();
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (!failure) body = <OrdersBoard initialOrders={page.orders} initialCursor={page.next} />;
    else {
      body = (
        <Notice>
          No se pudieron leer los pedidos: {failure}. En local suele ser la
          sesión de AWS vencida (<code>aws sso login</code>); en Vercel, el rol <code>AWS_ROLE_ARN</code> o sus permisos
          sobre la tabla. Revisa la página <a href="/admin/estado" className="underline">Estado</a>.
        </Notice>
      );
    }
  }

  return (
    <>
      <AdminHeader title="PEDIDOS" current="/admin/pedidos" operator={operator} />
      <div className="mt-8">{body}</div>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="soft-panel rounded-2xl px-5 py-4 text-stone">{children}</p>;
}
