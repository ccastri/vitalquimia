# Panorama de la arquitectura

```
                 ┌────────────── Vercel (Next.js 16) ──────────────┐
 Cliente ───────►│ Tienda: /, /tienda, /producto, /carrito          │──► WhatsApp (confirmación)
 (Píxel Meta)    │ Panel: /admin (pedidos, resumen, campañas,       │──► Telegram (avisos)
                 │        inventario, catálogo, estado)             │
                 │ Tarea diaria: /api/cron/retencion (Ley 1581)      │
                 └──────┬───────────────┬───────────────┬───────────┘
                        │ OIDC (sin llaves)              │ token del usuario del sistema
                 ┌──────▼──────┐  ┌─────▼──────────┐  ┌──▼──────────────────────────┐
                 │ S3          │  │ DynamoDB       │  │ Meta                         │
                 │ catálogo    │  │ vitalquimia-   │  │ - API de Conversiones        │
                 │ (JSON) y    │  │ pedidos:       │  │ - API de Marketing (pauta)   │
                 │ fotos       │  │ pedidos, stock,│  │ - Catálogo (items_batch)     │
                 │ → CloudFront│  │ movimientos,   │  └──────────────────────────────┘
                 └─────────────┘  │ historiales    │
                                  └────────────────┘
```

## Fuentes de verdad

| Dato | Dónde vive | Quién escribe | Concurrencia |
|---|---|---|---|
| Catálogo (productos, precios, fotos, visible, agotado) | S3 `catalogo/catalogo.json` | `/admin` (admin) | ETag (`If-Match`) |
| Fotos | S3 `productos/` vía CloudFront | `/admin` (subida firmada), sincronización Meta (`productos/meta/`) | Llaves nuevas por versión |
| Pedidos | DynamoDB, `id = VQ-…`, `tipo = pedido` | checkout, `/admin/pedidos` | Condiciones y transacciones |
| Stock | DynamoDB, `id = stock#<sku>`, `tipo = stock` | confirmar/cancelar pedidos, `/admin/inventario` | `ADD` atómico con condición, transacción con el pedido |
| Movimientos de stock | DynamoDB, `tipo = movimiento` (2 años) | ídem | Solo se agregan |
| Historial de catálogo y de pauta | DynamoDB, `tipo = catalogo` / `pauta` (2 años) | `/admin` | Solo se agregan |
| Borradores de campaña | DynamoDB, `id = campana#<uuid>`, `tipo = campana` | `/admin/campanas` (admin) | Versión en cada guardado; bloqueo condicional al publicar ([ADR 0008](decisiones/0008-campanas-desde-la-tienda.md)) |
| Campañas creadas desde la tienda | Meta (en `PAUSED` hasta activarlas) | Constructor de campañas | Ids guardados paso a paso: reintentar no duplica |
| Catálogo de Meta | Copia en Meta | La tienda, por API, al guardar el catálogo o el stock | Envío completo e idempotente |

Todo lo de DynamoDB va en **una sola tabla** con el índice `por_fecha` (`tipo` + `creado`): ver [ADR 0002](decisiones/0002-una-tabla-dynamodb.md).

## Flujos principales

1. **Pedido:** checkout → `placeOrder` valida con el catálogo del servidor (precios, agotados, unidades) → `createOrder` (transacción con marca de intento) → aviso por Telegram y `InitiateCheckout` a Meta después de responder.
2. **Confirmación:** `/admin/pedidos` → `changeOrderState` → en una transacción: estado del pedido + descuento de stock. Después: `Purchase` a Meta, catálogo y Meta actualizados si algo se agotó, aviso de stock bajo.
3. **Catálogo:** `/admin` guarda en S3 → `updateTag("catalog")` → la tienda muestra el cambio → sincronización con Meta en segundo plano.
4. **Medición:** Píxel en el navegador + CAPI en el servidor con el mismo `event_id` → Meta cuenta una vez. Atribución de último clic guardada en el pedido.

## Dónde poner código nuevo

- Lógica pura (sin AWS ni React), con pruebas: `vitalquimia/src/lib/*-shared.ts` o funciones puras en `src/lib/`.
- Acceso a AWS o Meta: `src/lib/*.ts` con `import "server-only"`.
- Acciones del panel: `src/app/admin/**/actions.ts` (`"use server"`, siempre con `requireOperator` o `requireAdmin`).
