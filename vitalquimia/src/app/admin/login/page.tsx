import { Suspense } from "react";
import { redirect } from "next/navigation";
import { configProblem, getOperator } from "@/lib/admin-session";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="soft-panel mx-auto max-w-md rounded-[2rem] px-6 py-8 sm:px-8">
      <p className="eyebrow text-bronze-deep">Panel de operadores</p>
      <h1 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak">INGRESAR</h1>
      <Suspense fallback={<p className="mt-6 text-stone">Cargando…</p>}>
        <LoginGate />
      </Suspense>
    </div>
  );
}

async function LoginGate() {
  if (await getOperator()) redirect("/admin/pedidos");
  const problem = configProblem();
  if (problem) {
    return (
      <p className="mt-6 text-sm text-stone">
        El panel no está configurado: {problem} En Vercel, después de agregar o cambiar una variable hay que volver a
        desplegar.
      </p>
    );
  }
  return <LoginForm />;
}
