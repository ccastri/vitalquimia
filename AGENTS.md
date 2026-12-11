# AGENTS.md · Vitalquimia

Instrucciones para agentes de código (Claude Code, Codex, etc.) y para las personas que trabajan en este repositorio.
Léelo completo antes de cambiar algo. El detalle está en [`docs/`](docs/README.md) y el trabajo en curso en [`specs/`](specs/README.md).

## Qué es

Vitalquimia es una tienda de perfumería árabe en Colombia. Vende por la web (`vitalquimia/`, Next.js en Vercel) y confirma
cada pedido por WhatsApp. La tienda existe para **vender más con un margen sano y sin errores de operación**. Todo cambio
debe empujar uno de los objetivos de [`docs/producto/objetivos.md`](docs/producto/objetivos.md) y decir cómo se medirá.

## Cómo se trabaja aquí: desarrollo guiado por especificaciones

Ningún cambio mediano o grande empieza por el código. El orden es este:

1. **Spec** (`specs/NNN-nombre/spec.md`): el problema, el objetivo que mueve, la métrica de éxito, el alcance y los
   **criterios de aceptación** verificables.
2. **Plan** (`plan.md`): cómo se construye, con archivos, modelo de datos, riesgos, pruebas y cómo se despliega y se revierte.
3. **Tareas** (`tareas.md`): pasos pequeños, cada uno con su verificación.
4. **Implementación**: una tarea a la vez, marcando el avance en `tareas.md`.
5. **Verificación**: cada criterio de aceptación con evidencia (comando, captura o prueba).
6. **Entrega y medición**: commit y despliegue solo con aprobación humana. Después se mide el resultado contra la meta de la spec.

Tamaños: **S**, un arreglo de menos de una hora sin cambios de datos, va directo con una línea en el commit. **M** lleva spec y tareas.
**L** lleva spec, plan, tareas y una decisión de arquitectura (ADR) si cambia algo estructural.
El flujo completo, los roles y las compuertas están en [`docs/agentes/flujo-sdd.md`](docs/agentes/flujo-sdd.md) y [`docs/agentes/roles.md`](docs/agentes/roles.md).

Habilidades del proyecto (`.claude/skills/`), para abrir Claude Code en esta carpeta:

| Comando | Qué hace |
|---|---|
| `/spec <idea>` | Redacta la spec con objetivo, métrica y criterios, y deja las preguntas abiertas para el dueño |
| `/planear <NNN>` | Escribe `plan.md` y `tareas.md` de una spec aprobada |
| `/implementar <NNN>` | Ejecuta las tareas una por una y verifica cada una |
| `/verificar <NNN>` | Revisa cada criterio de aceptación con evidencia y lo deja en la spec |

## Mapa rápido

| Ruta | Contenido |
|---|---|
| `vitalquimia/` | La tienda y el panel `/admin` (Next.js 16, React 19, Tailwind 4, pnpm). Manual de operación: [`vitalquimia/README.md`](vitalquimia/README.md) |
| `vitalquimia/src/lib/` | Lógica: catálogo (S3), pedidos (DynamoDB), stock, Meta, métricas. Lo puro y probable va aquí |
| `vitalquimia/src/app/admin/` | Panel de operadores: pedidos, resumen, campañas, inventario, catálogo, estado |
| `infra/` | Terraform: S3, CloudFront, DynamoDB, IAM (OIDC de Vercel, SSO). Ver [`infra/README.md`](infra/README.md) |
| `docs/` | Producto (objetivos, métricas, glosario), arquitectura y decisiones (ADR), reglas para agentes |
| `specs/` | Una carpeta por cambio: spec → plan → tareas. Índice y estados en [`specs/README.md`](specs/README.md) |
| `marca/`, `precios/`, `inventario*/`, `*.xlsx`, `*.pdf` | Archivos del negocio. **Ignorados por git: nunca al repositorio** |

## Comandos (en `vitalquimia/`)

```bash
pnpm install
pnpm dev                 # http://localhost:3000 (necesita `aws sso login --profile vitalquimia` para S3 y DynamoDB)
npx tsc --noEmit         # tipos: 0 errores
pnpm lint                # eslint: 0 errores
pnpm test                # vitest: lógica pura de src/lib
pnpm build               # compilación de producción
# Integración del stock contra DynamoDB real (solo con permiso del dueño; crea datos de prueba aislados y deja sus llaves para borrarlas):
DYNAMO_IT=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run src/lib/stock.dynamo.test.ts
```

Si `tsc` no reconoce una ruta nueva (`PageProps<"/admin/…">`), corre `npx next typegen`.
Next.js 16 cambia APIs: lee `vitalquimia/node_modules/next/dist/docs/` antes de usar algo que no conozcas (ver `vitalquimia/AGENTS.md`).

## Reglas no negociables

El detalle y el porqué de cada una están en [`docs/agentes/reglas.md`](docs/agentes/reglas.md).

1. **Secretos:** nunca leas en voz alta, copies, imprimas ni pegues en el chat los valores de `.env.local`, de Vercel ni los
   tokens de Meta, AWS o Telegram. Para verificar una variable, solo comprueba que existe.
2. **Git:** nunca se suben `.env*` (salvo `.env.example`), Excel, PDF, CSV, imágenes, ni las carpetas `marca/`, `precios/` o `inventario*/`.
   Commit y push solo cuando el dueño lo pide.
3. **Producción:** no escribas en la tabla real de DynamoDB, en el catálogo de S3 ni en Meta sin permiso explícito. Nada de pedidos de prueba.
   `terraform apply`, despliegues, cambios de presupuesto y envíos a terceros se confirman antes.
4. **Datos personales (Ley 1581):** nada de datos reales de clientes en código, pruebas, specs ni documentación. Lo que se envía a Meta va cifrado (SHA-256).
5. **El servidor decide:** precios, stock y totales se calculan en el servidor con el catálogo; nunca se confía en lo que manda el navegador.
6. **Concurrencia:** todo lo que dos personas pueden cambiar a la vez usa escritura condicional (ETag en S3, condiciones o transacciones en DynamoDB).
7. **Estados con icono y palabra**, nunca solo color. Textos del producto y comentarios en español de Colombia.
8. **No inventes datos del negocio** (metas, precios, NIT, políticas). Si falta, va como pregunta abierta en la spec.

## Definición de hecho

Un cambio está hecho cuando cumple [`docs/agentes/definicion-de-hecho.md`](docs/agentes/definicion-de-hecho.md). En corto:
criterios de aceptación verificados con evidencia, `tsc`, `lint` y `test` en verde, documentación actualizada en el mismo cambio
(README de operación si cambia cómo trabaja el equipo; ADR si cambia la arquitectura) y la spec con su estado al día.
