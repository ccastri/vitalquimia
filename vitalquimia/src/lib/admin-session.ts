// Operator sessions for /admin: a signed, httpOnly cookie. No database needed.
//   ADMIN_OPERADORES="camilo:scrypt.<sal>.<hash>:admin,ana:scrypt.<sal>.<hash>:operador"
//     usuario:clave[:rol] separados por comas. La clave va cifrada (genera la entrada con `pnpm clave`);
//     una clave en texto plano todavía funciona, pero /admin/estado la marca para cambiarla.
//     Rol: "admin" (todo) u "operador" (pedidos; el catálogo solo lectura). Sin rol = admin.
//   ADMIN_SESSION_SECRET=<random string, 32+ characters>
// Cambiar la clave de un operador cierra sus sesiones abiertas; cambiar el secreto cierra todas.
import "server-only";
import { createHash, createHmac } from "node:crypto";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DUMMY_HASH, isHashed, sameText, verifyPassword } from "./passwords";

const COOKIE = "vq_admin";
const MAX_AGE_SECONDS = 60 * 60 * 12;

export type Role = "admin" | "operador";
type OperatorEntry = { secret: string; role: Role };
export type Operator = { name: string; role: Role };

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
  const map = new Map<string, OperatorEntry>();
  for (const raw of env("ADMIN_OPERADORES").split(/[,\n]/)) {
    const entry = raw.trim().replace(/^(["'])([\s\S]*)\1$/, "$2");
    const i = entry.indexOf(":");
    if (i <= 0) continue;
    let rest = entry.slice(i + 1).trim();
    let role: Role = "admin";
    const m = /:(admin|operador)$/.exec(rest);
    if (m) {
      role = m[1] as Role;
      rest = rest.slice(0, -m[0].length);
    }
    map.set(entry.slice(0, i).trim().toLowerCase(), { secret: rest, role });
  }
  return map;
}

export const adminConfigured = () => configProblem() === null;

/** Operadores configurados (sin claves), para la página de estado. */
export const operatorList = () =>
  [...operators()].map(([name, e]) => ({ name, role: e.role, hashed: isHashed(e.secret) }));

/** Qué falta en la configuración, en palabras, o null si está completa. */
export function configProblem(): string | null {
  if (operators().size === 0) return "Falta ADMIN_OPERADORES (formato usuario:clave, separados por comas).";
  const n = env("ADMIN_SESSION_SECRET").length;
  if (n < 32) return `ADMIN_SESSION_SECRET tiene ${n} caracteres; necesita al menos 32.`;
  return null;
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

/** Huella de la clave guardada: si la clave cambia, las cookies anteriores dejan de valer. */
const version = (e: OperatorEntry) => createHash("sha256").update(e.secret).digest("base64url").slice(0, 12);

/** Returns the normalized operator name if the credentials are valid. */
export function checkCredentials(name: string, password: string): string | null {
  const user = name.trim().toLowerCase();
  const entry = operators().get(user);
  // Con usuario inexistente igual se calcula un hash: la respuesta tarda lo mismo.
  const ok = verifyPassword(password, entry?.secret ?? DUMMY_HASH);
  return ok && entry ? user : null;
}

export async function startSession(user: string) {
  await connection();
  const entry = operators().get(user);
  if (!entry) throw new Error("Operador desconocido.");
  const payload = Buffer.from(JSON.stringify({ u: user, v: version(entry), exp: Date.now() + MAX_AGE_SECONDS * 1000 })).toString(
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

/** The signed-in operator, or null. Rejects expired cookies, removed operators and changed passwords. */
export async function getOperatorInfo(): Promise<Operator | null> {
  // Read the cookie first: it makes callers request-time, so env changes apply without a rebuild.
  const value = (await cookies()).get(COOKIE)?.value;
  await connection(); // usa la hora actual: siempre en tiempo de petición, nunca al prerenderizar
  if (!adminConfigured()) return null;
  const [payload, signature] = value?.split(".") ?? [];
  if (!payload || !signature || !sameText(signature, sign(payload))) return null;
  try {
    const { u, v, exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; v?: string; exp: number };
    const entry = operators().get(u);
    if (!entry || Date.now() >= exp || v !== version(entry)) return null;
    return { name: u, role: entry.role };
  } catch {
    return null;
  }
}

export async function getOperator(): Promise<string | null> {
  return (await getOperatorInfo())?.name ?? null;
}

/** Use at the top of every admin page and server action. */
export async function requireOperator(): Promise<string> {
  return (await requireOperatorInfo()).name;
}

export async function requireOperatorInfo(): Promise<Operator> {
  const op = await getOperatorInfo();
  if (!op) redirect("/admin/login");
  return op;
}

/** Para acciones que cambian el catálogo: solo rol admin. */
export async function requireAdmin(): Promise<string> {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") throw new Error("Solo un administrador puede hacer este cambio.");
  return op.name;
}
