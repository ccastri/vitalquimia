// Claves de operadores cifradas con scrypt. Formato guardado en ADMIN_OPERADORES:
//   scrypt.<sal base64url>.<hash base64url>
// Se usan puntos y no "$" porque Next expande "$VAR" en .env.local. Genera una con `pnpm clave`
// (scripts/clave.mjs usa exactamente los mismos parámetros).
import "server-only";
import { createHash, scryptSync, timingSafeEqual } from "node:crypto";

const PARAMS = { N: 16384, r: 8, p: 1 } as const;
const KEYLEN = 32;

export const isHashed = (stored: string) => /^scrypt\.[\w-]{16,}\.[\w-]{40,}$/.test(stored);

/** Comparación en tiempo constante de dos textos de cualquier largo. */
export const sameText = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Verifica una clave contra lo guardado: hash scrypt o, mientras se migra, texto plano. */
export function verifyPassword(password: string, stored: string): boolean {
  if (!isHashed(stored)) return sameText(password, stored);
  const [, salt, hash] = stored.split(".");
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length, PARAMS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Hash de relleno: verifica contra algo para que un usuario inexistente tarde lo mismo. */
export const DUMMY_HASH = `scrypt.${Buffer.alloc(16, 1).toString("base64url")}.${Buffer.alloc(KEYLEN, 2).toString("base64url")}`;
