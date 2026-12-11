# 001 · Integración con Meta: catálogo, medición y panel de campañas

- **Estado:** Implementada (sin desplegar)
- **Objetivo:** O1 — Pauta rentable
- **Tamaño:** L
- **Dueño:** dueño de Vitalquimia
- **Fecha:** 2026-12-10 (spec escrita después de implementar, para dejar el registro)

## Problema
La pauta en Meta se manejaba sin datos de la tienda: el catálogo se subía a mano en Excel, el Píxel solo veía el navegador
(los bloqueadores lo frenan), Meta no sabía qué pedidos terminaban en venta y no había un lugar para ver CPC, CPM, CPA y ROAS
junto con las ventas confirmadas.

## Resultado esperado y métrica
- **Métrica de éxito:** ROAS real por campaña, visible en `/admin/campanas`.
- **Apoyo:** % de pedidos desde Meta con campaña reconocida; calidad de coincidencia de eventos en el Administrador de eventos.
- **Línea base:** por medir (no existía). **Meta:** por definir con el dueño después del primer mes.

## Alcance
**Incluye:** sincronización del catálogo por API; Píxel enriquecido con deduplicación; API de Conversiones (`InitiateCheckout`, `Purchase`);
atribución de último clic en cada pedido; panel de campañas con métricas, pausar/activar y presupuesto; página `/privacidad`;
verificación del dominio por etiqueta meta.

**No incluye:** crear campañas o anuncios desde la tienda (botón «Promocionar», segunda fase); reglas automáticas de presupuesto;
feed CSV público (rechazado por el dueño, ver ADR 0005).

## Criterios de aceptación
- **CA-1** Al guardar el catálogo en `/admin`, Meta recibe en segundo plano todos los productos visibles con foto, con `id` = SKU, precio en COP, disponibilidad y foto JPG cuadrada ≥ 600 px; lo que dejó de estar visible se borra en Meta.
- **CA-2** Si la lectura del catálogo devuelve 0 productos, no se borra nada en Meta y el error queda visible.
- **CA-3** «Sincronizar ahora» en `/admin/campanas` muestra enviados, quitados, sin enviar (con motivo) y rechazados por Meta.
- **CA-4** El Píxel envía `contents`, `num_items` y valor; `InitiateCheckout` del navegador y del servidor comparten `event_id` = `checkout-<pedido>`.
- **CA-5** Al confirmar un pedido se envía `Purchase` una sola vez por pedido, con datos del cliente cifrados SHA-256; confirmarlo de nuevo no lo duplica.
- **CA-6** Un fallo de Meta nunca impide guardar ni confirmar un pedido.
- **CA-7** Cada pedido web guarda UTM, `fbclid`, `_fbp`, `_fbc`, IP y navegador de la última visita con clic pagado (30 días); al anonimizar se borran IP, navegador y cookies.
- **CA-8** `/admin/campanas` (solo admin) muestra inversión, ROAS, CPA, CPM, CTR, CPC, frecuencia y conversaciones según Meta, y pedidos, ventas, ROAS y CPA reales según la tienda.
- **CA-9** Pausar, activar y cambiar presupuesto piden confirmación, solo actúan sobre campañas de la cuenta configurada, respetan el tope `META_MAX_DAILY_BUDGET`, no pisan un presupuesto que cambió mientras tanto y quedan en el registro.
- **CA-10** Fuera de producción no se envían eventos a Meta salvo con `META_TEST_EVENT_CODE`.

## Datos, permisos y privacidad
Atribución en el pedido (borrada parcialmente al anonimizar). A Meta van celular, nombre, ciudad y departamento cifrados.
`/privacidad` lo explica. Tokens solo en Vercel y `.env.local`.

## Decisiones tomadas
- 2026-12-10 Sin feed público: sincronización por `items_batch` (ADR 0005).
- 2026-12-10 Fotos JPG en `productos/meta/` de S3 porque Meta no acepta todas las WebP.
- 2026-12-10 `Purchase` al confirmar, no al crear el pedido (ADR 0003, 0006).

## Verificación
| CA | Resultado | Evidencia |
|---|---|---|
| CA-1, CA-3 | ⏳ | Necesita `META_CATALOG_ID` y token. Conversión JPG probada en local (600×600) |
| CA-2 | ✓ | `syncMetaCatalog` lanza error si `items` está vacío (`src/lib/meta-catalog.ts`) |
| CA-4 | ✓ | `track()` con `eventID` y `checkoutEventId` (`src/lib/analytics.ts`, `Checkout.tsx`) |
| CA-5, CA-6 | ✓ revisión / ⏳ en Meta | `markMetaPurchase` condicional + `after()` con `try/catch` (`meta-capi.ts`) |
| CA-7 | ✓ revisión | `readAttribution`, `anonymizeOrder` con `REMOVE` |
| CA-8, CA-9 | ⏳ | Necesita `META_ADS_TOKEN` y `META_AD_ACCOUNT_ID` |
| CA-10 | ✓ | `shouldSend()` en `meta-capi.ts` |

## Resultado (después de entregar)
Pendiente.
