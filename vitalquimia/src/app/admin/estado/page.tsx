import { Suspense } from "react";
import { configProblem, operatorList, requireOperator } from "@/lib/admin-session";
import { getCatalog } from "@/lib/catalog";
import { adminUrl, notifyEnabled } from "@/lib/notify";
import { checkOrdersTable, ordersEnabled, retentionDays } from "@/lib/orders";
import { readCatalog, s3Enabled } from "@/lib/s3";
import { AdminHeader } from "../AdminHeader";
import { TestNotification } from "./TestNotification";

export const metadata = { title: "Estado del sistema" };

type Level = "ok" | "warn" | "error";
type Check = { name: string; level: Level; summary: string; detail?: React.ReactNode; action?: React.ReactNode };

const LEVEL: Record<Level, { icon: string; word: string; cls: string }> = {
  ok: { icon: "✓", word: "Funciona", cls: "bg-cream text-olive-deep ring-1 ring-sand" },
  warn: { icon: "⚠", word: "Revisar", cls: "bg-peach text-ink" },
  error: { icon: "✕", word: "Falla", cls: "bg-red-50 text-red-700 ring-1 ring-red-200" },
};

/** Muestra un valor de configuración tal cual, entre comillas: así se ven espacios, comillas o letras de más. */
const Raw = ({ value }: { value: string | undefined }) =>
  value ? <code className="rounded bg-linen px-1.5 py-0.5 text-[12px]">{JSON.stringify(value)}</code> : <em>sin definir</em>;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function StatusPage() {
  return (
    <Suspense fallback={<p className="text-stone">Revisando el sistema…</p>}>
      <Status />
    </Suspense>
  );
}

async function Status() {
  const operator = await requireOperator();
  const checks = await Promise.all([access(), aws(), catalogS3(), shop(), orders(), notices(), privacy()]);
  const worst = checks.some((c) => c.level === "error") ? "error" : checks.some((c) => c.level === "warn") ? "warn" : "ok";

  return (
    <>
      <AdminHeader title="ESTADO" current="/admin/estado" operator={operator} />
      <p className={`mt-8 rounded-xl px-5 py-4 text-sm font-semibold ${LEVEL[worst].cls}`}>
        <span aria-hidden>{LEVEL[worst].icon}</span>{" "}
        {worst === "ok"
          ? "Todo funciona."
          : worst === "warn"
            ? "Funciona, pero hay cosas por revisar."
            : "Hay partes que no funcionan: revisa las marcadas como «Falla»."}
        <span className="ml-2 font-normal text-stone">
          Revisado {new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", timeStyle: "medium" }).format(new Date())}
          . Recarga la página para revisar de nuevo.
        </span>
      </p>
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {checks.map((c) => (
          <li key={c.name} className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <h2 className="t-name text-base">{c.name}</h2>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${LEVEL[c.level].cls}`}>
                <span aria-hidden>{LEVEL[c.level].icon}</span> {LEVEL[c.level].word}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-ink/80">{c.summary}</p>
            {c.detail && <div className="t-note mt-2 space-y-1 break-words">{c.detail}</div>}
            {c.action && <div className="mt-3">{c.action}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

async function access(): Promise<Check> {
  const problem = configProblem();
  if (problem) return { name: "Acceso al panel", level: "error", summary: problem };
  const ops = operatorList();
  const plain = ops.filter((o) => !o.hashed);
  return {
    name: "Acceso al panel",
    level: plain.length ? "warn" : "ok",
    summary: plain.length
      ? `${plain.map((o) => o.name).join(", ")} ${plain.length === 1 ? "tiene la clave" : "tienen la clave"} sin cifrar en ADMIN_OPERADORES. Genera la entrada con «pnpm clave» y reemplázala.`
      : `${ops.length} operadores con clave cifrada.`,
    detail: (
      <>
        {ops.map((o) => (
          <p key={o.name}>
            {o.name}: {o.role === "admin" ? "administrador (todo)" : "operador (pedidos; catálogo solo lectura)"} ·{" "}
            {o.hashed ? "✓ clave cifrada" : "⚠ clave sin cifrar"}
          </p>
        ))}
        <p>Ingreso: 5 intentos fallidos bloquean al usuario 15 min. Las sesiones duran 12 h.</p>
      </>
    ),
  };
}

async function aws(): Promise<Check> {
  const region = process.env.AWS_REGION;
  const role = process.env.AWS_ROLE_ARN;
  const profile = process.env.AWS_PROFILE;
  const detail = (
    <>
      <p>Región: <Raw value={region} /></p>
      {role ? <p>Rol (Vercel OIDC): <Raw value={role} /></p> : <p>Perfil local: <Raw value={profile} /></p>}
    </>
  );
  if (!region) return { name: "Credenciales de AWS", level: "error", summary: "Falta AWS_REGION.", detail };
  return {
    name: "Credenciales de AWS",
    level: "ok",
    summary: role ? "Usa el rol de Vercel (sin llaves)." : "Usa el perfil de AWS de este equipo (sesión SSO).",
    detail,
  };
}

async function catalogS3(): Promise<Check> {
  const name = "Catálogo en S3 (lo que edita el panel)";
  const detail = (
    <>
      <p>Bucket: <Raw value={process.env.S3_BUCKET} /></p>
      <p>Fotos: <Raw value={process.env.S3_PUBLIC_URL} /></p>
    </>
  );
  if (!s3Enabled()) return { name, level: "error", summary: "Faltan S3_BUCKET o S3_PUBLIC_URL.", detail };
  try {
    const catalog = await readCatalog();
    if (!catalog) return { name, level: "error", summary: "El catálogo no existe en el bucket (pnpm migrar).", detail };
    const { rows, updatedAt, updatedBy } = catalog.data;
    const when = updatedAt
      ? new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }).format(new Date(updatedAt))
      : "—";
    return { name, level: "ok", summary: `${rows.length} presentaciones. Último cambio: ${when}${updatedBy ? ` por ${updatedBy}` : ""}.`, detail };
  } catch (e) {
    return { name, level: "error", summary: `No se pudo leer: ${message(e)}`, detail };
  }
}

async function shop(): Promise<Check> {
  const name = "Tienda (lo que ven los clientes)";
  try {
    const products = await getCatalog();
    const live = products.filter((p) => p.variants.length).length;
    return {
      name,
      level: live ? "ok" : "error",
      summary: live ? `${live} productos publicados.` : "La tienda no tiene productos.",
      detail: <p>Los cambios del panel se ven en la tienda al guardar; si no, en máximo 5 minutos.</p>,
    };
  } catch (e) {
    return { name, level: "error", summary: `No se pudo cargar: ${message(e)}` };
  }
}

async function orders(): Promise<Check> {
  const name = "Pedidos (DynamoDB)";
  const detail = <p>Tabla: <Raw value={process.env.PEDIDOS_TABLE} /> (debe ser exactamente &quot;vitalquimia-pedidos&quot;)</p>;
  if (!ordersEnabled()) {
    return {
      name,
      level: "error",
      summary: "PEDIDOS_TABLE no está definida: los pedidos de la tienda no se guardan, solo llegan por WhatsApp.",
      detail,
    };
  }
  const res = await checkOrdersTable();
  return res.ok
    ? { name, level: "ok", summary: `Lee y guarda pedidos. ${res.total} pedidos en la tabla.`, detail }
    : { name, level: "error", summary: `No responde: ${res.error}`, detail };
}

async function notices(): Promise<Check> {
  const name = "Avisos de pedidos nuevos (Telegram)";
  const url = adminUrl();
  const detail = (
    <>
      <p>Enlace del aviso: {url ? <Raw value={url} /> : <em>sin enlace (define SITE_URL)</em>}</p>
    </>
  );
  if (!notifyEnabled()) {
    return {
      name,
      level: "warn",
      summary: "Desactivados: define TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID para recibir cada pedido en el celular.",
      detail,
    };
  }
  return { name, level: "ok", summary: "Activos: cada pedido de la tienda llega al chat de Telegram.", detail, action: <TestNotification /> };
}

async function privacy(): Promise<Check> {
  const name = "Datos personales (Ley 1581)";
  const days = retentionDays();
  const detail = (
    <>
      <p>
        Plazo: <Raw value={process.env.RETENCION_DIAS ?? `${days} (por defecto)`} /> días. Después, los pedidos entregados,
        cancelados o sin respuesta quedan sin nombre, celular, dirección ni notas; se conservan productos y totales.
      </p>
      <p>Para borrar los datos de un cliente que lo pida: detalle del pedido → «Privacidad del cliente».</p>
    </>
  );
  return (process.env.CRON_SECRET ?? "").length >= 16
    ? { name, level: "ok", summary: `Se borran solos a los ${days} días (tarea diaria a las 3 a. m.).`, detail }
    : {
        name,
        level: "warn",
        summary: "La tarea diaria no está activa: define CRON_SECRET (16+ caracteres) en Vercel y vuelve a desplegar.",
        detail,
      };
}
