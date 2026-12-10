// Operator sessions for /admin: a signed, httpOnly cookie. No database needed.
//   ADMIN_OPERADORES="camilo:clave-larga,ana:otra-clave"  (name:password, comma separated)
//   ADMIN_SESSION_SECRET=<random string, 32+ characters>
import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "vq_admin";
const MAX_AGE_SECONDS = 60 * 60 * 12;

/**
 * Lee una variable tolerando cómo suele pegarse en el panel de Vercel: comillas alrededor,
 * espacios o saltos de línea al final. Sin esto, `"ccastri:clave"` hace que el usuario sea `"ccastri`.
 */
function env(name: string) {
  return (process.env[name] ?? "").trim().replace(/^(["'])([\s\S]*)\1$/, "$2").trim();
}

function secret() {
  const value = env("ADMIN_SESSION_SECRET");
  if (value.length < 32) throw new Error("ADMIN_SESSION_SECRET debe tener al menos 32 caracteres.");
  return value;
}

function operators() {
  const map = new Map<string, string>();
  for (const raw of env("ADMIN_OPERADORES").split(/[,\n]/)) {
    const entry = raw.trim().replace(/^(["'])([\s\S]*)\1$/, "$2");
    const i = entry.indexOf(":");
    if (i > 0) map.set(entry.slice(0, i).trim().toLowerCase(), entry.slice(i + 1).trim());
  }
  return map;
}

export const adminConfigured = () => configProblem() === null;

/** Qué falta en la configuración, en palabras, o null si está completa. */
export function configProblem(): string | null {
  if (operators().size === 0) return "Falta ADMIN_OPERADORES (formato usuario:clave, separados por comas).";
  const n = env("ADMIN_SESSION_SECRET").length;
  if (n < 32) return `ADMIN_SESSION_SECRET tiene ${n} caracteres; necesita al menos 32.`;
  return null;
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

/** Constant-time comparison of two strings of any length. */
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Returns the normalized operator name if the credentials are valid. */
export function checkCredentials(name: string, password: string): string | null {
  const user = name.trim().toLowerCase();
  const expected = operators().get(user);
  const ok = same(password, expected ?? `\u0000${password}`);
  return ok && expected !== undefined ? user : null;
}

export async function startSession(user: string) {
  await connection();
  const payload = Buffer.from(JSON.stringify({ u: user, exp: Date.now() + MAX_AGE_SECONDS * 1000 })).toString(
    "base64url",
  );
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/admin",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).set(COOKIE, "", { path: "/admin", maxAge: 0 });
}

/** The signed-in operator, or null. Rejects expired cookies and removed operators. */
export async function getOperator(): Promise<string | null> {
  // Read the cookie first: it makes callers request-time, so env changes apply without a rebuild.
  const value = (await cookies()).get(COOKIE)?.value;
  await connection(); // usa la hora actual: siempre en tiempo de petición, nunca al prerenderizar
  if (!adminConfigured()) return null;
  const [payload, signature] = value?.split(".") ?? [];
  if (!payload || !signature || !same(signature, sign(payload))) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; exp: number };
    return Date.now() < exp && operators().has(u) ? u : null;
  } catch {
    return null;
  }
}

/** Use at the top of every admin page and server action. */
export async function requireOperator(): Promise<string> {
  const user = await getOperator();
  if (!user) redirect("/admin/login");
  return user;
}
