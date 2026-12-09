"use client";

import { useActionState } from "react";
import { login } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        <span className="eyebrow text-stone">Usuario</span>
        <input
          name="usuario"
          required
          autoComplete="username"
          defaultValue={state?.usuario}
          key={state?.usuario}
          className="admin-input mt-1"
        />
      </label>
      <label className="block">
        <span className="eyebrow text-stone">Clave</span>
        <input name="clave" type="password" required autoComplete="current-password" className="admin-input mt-1" />
      </label>
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="cta-primary w-full disabled:opacity-60">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
