// Genera la entrada de un operador para ADMIN_OPERADORES con la clave cifrada (scrypt).
//   pnpm clave              → pide usuario, rol y clave (la clave no se muestra al escribir)
// Copia la línea que imprime en ADMIN_OPERADORES (.env.local y Vercel), separando operadores con comas.
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";

const PARAMS = { N: 16384, r: 8, p: 1 }; // los mismos de src/lib/passwords.ts
const KEYLEN = 32;

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else if (!s.includes("\n") && !s.includes("\r")) rl.output.write("•");
        else rl.output.write("\n");
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

const user = (await ask("Usuario (sin espacios): ")).trim().toLowerCase();
if (!/^[a-z0-9._-]{2,40}$/.test(user)) {
  console.error("Usuario no válido: usa letras, números, punto, guion o guion bajo.");
  process.exit(1);
}
const rol = (await ask("Rol [admin/operador] (Enter = admin): ")).trim().toLowerCase() || "admin";
if (!["admin", "operador"].includes(rol)) {
  console.error("El rol debe ser admin u operador.");
  process.exit(1);
}
const pass = await ask("Clave (mínimo 12 caracteres): ", true);
if (pass.length < 12) {
  console.error("La clave debe tener al menos 12 caracteres.");
  process.exit(1);
}
const again = await ask("Repite la clave: ", true);
if (again !== pass) {
  console.error("Las claves no coinciden.");
  process.exit(1);
}

const salt = randomBytes(16);
const hash = scryptSync(pass.normalize("NFKC"), salt, KEYLEN, PARAMS);
console.log("\nAgrega esta entrada a ADMIN_OPERADORES (separa operadores con comas):\n");
console.log(`${user}:scrypt.${salt.toString("base64url")}.${hash.toString("base64url")}:${rol}\n`);
