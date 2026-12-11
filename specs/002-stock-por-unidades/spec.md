# 002 · Stock por unidades para la operación diaria

- **Estado:** Implementada (sin desplegar)
- **Objetivo:** O3 — Catálogo y stock confiables (apoya O1: no pautar lo que no hay)
- **Tamaño:** L
- **Dueño:** dueño de Vitalquimia (pidió implementarlo el 2026-12-10)
- **Fecha:** 2026-12-10

## Problema
La tienda solo sabe si una presentación está «agotada» (sí/no), y esa marca la pone una persona a mano. Una venta no descuenta
nada: se puede vender la misma última unidad dos veces, seguir pautando en Meta un perfume que ya no hay, y nadie sabe cuántas
unidades quedan sin contar la bodega. La operación diaria (recibir mercancía, confirmar pedidos, contar) no tiene registro.

## Resultado esperado y métrica
- **Métrica de éxito:** pedidos confirmados que no se pudieron surtir por falta de mercancía (meta: 0).
- **Apoyo:** diferencias entre el conteo físico y el sistema en cada conteo; productos agotados con pauta activa.
- **Línea base:** por medir (hoy no se registra). **Meta:** 0 pedidos sin surtir; la de diferencias de conteo la define el dueño.

## Alcance
**Incluye:**
- Unidades por presentación (SKU), opcionales: una presentación sin stock registrado queda «sin control» y se vende como hoy.
- Descuento automático al **confirmar** un pedido y devolución automática si después se cancela o queda sin respuesta.
- Ajuste automático al editar un pedido confirmado.
- Bloqueo en la tienda y al confirmar cuando no alcanzan las unidades.
- Agotado automático en la tienda y en Meta al llegar a 0, y disponible otra vez al reponer.
- Pestaña **Inventario** en `/admin`: unidades, por confirmar, disponible, estado; entradas de mercancía; ajustes; conteo con Excel; movimientos.
- Aviso por Telegram cuando una presentación queda en stock bajo o se agota.
- Cantidad enviada a Meta en el catálogo.

**No incluye** (y por qué):
- Reservar stock al crear el pedido: la venta existe al confirmar (ADR 0003); reservar bloquearía mercancía con pedidos sin respuesta.
- Varias bodegas o puntos de venta: hoy hay una sola operación.
- Costo promedio o valorización del inventario: es contabilidad; se puede agregar después con las entradas.
- Mostrar a los clientes cuántas unidades quedan («últimas 2»): decisión comercial, queda en el backlog.
- Ventas fuera de la tienda (local, WhatsApp sin registrar): se registran como pedido manual en `/admin/pedidos` o con un ajuste.

## Historias
- Como **operador**, quiero registrar la mercancía que llega para que la tienda la pueda vender.
- Como **operador**, quiero que al confirmar un pedido se descuenten las unidades, para no vender lo que no hay.
- Como **admin**, quiero cargar un conteo físico desde Excel y ver las diferencias antes de aplicarlo.
- Como **admin**, quiero ver qué se movió, quién lo hizo y por qué.
- Como **cliente**, no quiero hacer un pedido de algo que ya no hay.

## Criterios de aceptación
- **CA-1** Dada una presentación sin stock registrado, cuando se pide o se confirma, entonces funciona como hoy (sin límite) y el inventario la muestra «— Sin control».
- **CA-2** Dada una presentación con N unidades, cuando un operador confirma un pedido con k ≤ N, entonces el pedido queda *Confirmado* y las unidades pasan a N − k **en la misma escritura**; queda un movimiento «venta» con el número del pedido.
- **CA-3** Dada una presentación con N unidades, cuando se intenta confirmar un pedido con k > N, entonces **no** se confirma, el estado no cambia y el operador ve «Solo quedan N de …».
- **CA-4** Dados dos operadores que confirman a la vez dos pedidos por la última unidad, entonces solo uno se confirma y el otro recibe el mensaje de CA-3. Las unidades nunca quedan negativas.
- **CA-5** Dado un pedido confirmado (con stock descontado), cuando pasa a *Cancelado* o *Sin respuesta*, entonces se devuelven exactamente las unidades descontadas, con movimiento «devolución». Repetir el cambio o reconfirmar no descuenta ni devuelve dos veces.
- **CA-6** Dado un pedido confirmado, cuando se edita (cantidades o productos), entonces el stock se ajusta por la diferencia en la misma escritura, con movimiento «edición»; si no alcanza, la edición no se guarda y se explica.
- **CA-7** Los pedidos confirmados antes de activar el stock no devuelven unidades al cancelarse.
- **CA-8** Dada una presentación con 0 unidades, entonces la tienda la muestra «Agotado» y no deja agregarla ni pedirla; en el checkout, pedir más unidades de las que hay responde «Solo quedan N».
- **CA-9** Cuando una presentación llega a 0 o vuelve a tener unidades, entonces la tienda se actualiza y el catálogo de Meta se sincroniza (disponible / sin existencias y cantidad).
- **CA-10** Un operador puede registrar **entradas** (sumar unidades con nota). Solo un admin puede **ajustar** (fijar el número), cargar un conteo, empezar o dejar el control de un SKU.
- **CA-11** El conteo con Excel: se descarga una plantilla con todas las presentaciones y sus unidades; al cargarla, se ve una vista previa con las diferencias (antes → después) y nada cambia hasta «Aplicar». Filas vacías no cambian nada; valores no válidos se marcan con su fila y bloquean la carga.
- **CA-12** Cada cambio de unidades deja un movimiento con fecha, SKU, cambio (+/−), saldo, motivo, referencia (pedido) y quién lo hizo, visible en Inventario. Los movimientos se guardan 2 años.
- **CA-13** Cuando una venta deja una presentación en stock bajo (≤ 3, configurable) o en 0, llega un aviso por Telegram (si está configurado). Un fallo de Telegram o de Meta no deshace ni bloquea la confirmación.
- **CA-14** El inventario muestra, por presentación: unidades, unidades en pedidos *Por confirmar*, disponible (unidades − por confirmar) y un estado con icono y palabra (✓ Disponible, ⚠ Bajo, ✕ Agotado, — Sin control). Los SKU con stock que ya no existen en el catálogo aparecen aparte.

## Datos, permisos y privacidad
Ítems nuevos en la tabla de pedidos: `stock#<sku>` y `mov#…` (sin datos personales). El pedido guarda lo descontado (`stock`).
Operador: ver inventario y registrar entradas. Admin: todo. Meta recibe la cantidad por SKU.

## Riesgos
| Riesgo | Mitigación |
|---|---|
| Doble descuento por reintentos o doble clic | Condición sobre el estado y `attribute_not_exists(stock)` en la transacción |
| Stock negativo por concurrencia | Condición `unidades >= k` en cada SKU dentro de la transacción |
| Cambiar el `id` o la presentación de un producto deja el stock huérfano | Sección «SKU sin producto» en Inventario para trasladarlo con ajustes |
| El equipo no carga el stock inicial y todo queda «sin control» | Plantilla de conteo con todas las presentaciones; el control se activa por SKU |
| Caída de AWS en local o en producción | Si no se puede leer el stock, la tienda sigue funcionando como «sin control» para mostrar; confirmar sí exige la transacción |

## Preguntas abiertas
- [ ] ¿El umbral de stock bajo de 3 unidades sirve, o varía por producto? (Hoy: `STOCK_BAJO`, global.)
- [ ] ¿Mostrar «últimas unidades» a los clientes? (Fuera de alcance; backlog.)

## Decisiones tomadas
- 2026-12-10 Descontar al confirmar, no al crear el pedido (ADR 0003, 0007).
- 2026-12-10 Stock en DynamoDB, no en el catálogo de S3 (ADR 0007).
- 2026-12-10 Un pedido enviado que se cancela también devuelve las unidades (se asume que la mercancía vuelve); si no volvió, el admin hace un ajuste.
- 2026-12-10 Cantidades por confirmar solo informativas: no bloquean la venta.
- 2026-12-10 La prueba real encontró un error previo: «Editar pedido» usaba `items` (palabra reservada de DynamoDB) sin alias, así
  que **toda edición de pedidos fallaba en producción**. Corregido con `ExpressionAttributeNames` en los dos caminos de edición.

## Verificación
Fecha: 2026-12-10. `npx tsc --noEmit` ✓ · `pnpm lint` ✓ · `pnpm test` ✓ (22 pruebas) · páginas locales responden 200 (`/`, `/tienda`, `/producto/…`, `/carrito`, `/admin/inventario`).
**Integración con DynamoDB real (2026-12-10, con permiso del dueño):** `src/lib/stock.dynamo.test.ts`, 11/11 ✓. Usó SKU `zz-prueba-agente-*`
y pedidos fechados en el año 2000 (fuera de listados y resumen), sin pasar por el panel (sin Telegram ni Meta). Los 36 registros creados se borraron y un barrido posterior confirmó 0 restantes.

| CA | Resultado | Evidencia |
|---|---|---|
| CA-1 | ✓ | `stock-shared.test.ts` «un SKU sin control…», `stock.test.ts` «sin stock registrado no cambia nada»; `getStock` solo devuelve SKU con `unidades` |
| CA-2 | ✓ DynamoDB real | `stockTransition` probado; `setOrderState` (`orders.ts`) une pedido + `ADD unidades` en una `TransactWrite`; movimiento «venta» en `afterStockChange` |
| CA-3 | ✓ DynamoDB real | Pre-chequeo y `shortages()` → `sin_stock` → mensaje «No se confirmó: Solo quedan N…» (`admin/actions.ts`) |
| CA-4 | ✓ DynamoDB real | Condición `unidades >= :need` por SKU dentro de la transacción; el segundo recibe `sin_stock` |
| CA-5 | ✓ DynamoDB real | Pruebas de `stockTransition` e integración (cancelar devuelve una sola vez); condiciones `attribute_not_exists(stock)` / `attribute_exists(stock)` en el pedido |
| CA-6 | ✓ DynamoDB real | Pruebas de `diffUnits` e integración (diferencia y rechazo sin unidades); `updateHeldOrder` en una transacción; `buildOrderData` cuenta lo ya descontado |
| CA-7 | ✓ DynamoDB real | Integración y prueba «un pedido confirmado antes del stock no devuelve» |
| CA-8 | ✓ | `applyStock` probado; `buildOrderData` responde «Solo quedan N» / «está agotado» |
| CA-9 | ✓ revisión · ⏳ Meta | `crossedZero` probado; `updateTag("catalog")` + `syncMetaCatalogLater()`; `quantity_to_sell_on_facebook` en `meta-catalog.ts` |
| CA-10 | ✓ DynamoDB real (datos) · revisión (roles) | `registerEntry` (cualquier operador, solo SKU controlados); `adjustUnits`, `stopControl`, conteo: `operator(true)` |
| CA-11 | ✓ | `parseCount` probado; `readCount` + `previewCount` sin escribir; `applyCount` con `setUnits` condicional; «Aplicar» deshabilitado con errores |
| CA-12 | ✓ DynamoDB real | `logMovements` con fecha, SKU, delta, saldo, motivo, ref, por; TTL 2 años; tabla en Inventario |
| CA-13 | ✓ revisión | `notifyStock` en `after()` con `try/catch`; umbral `lowStockThreshold` probado |
| CA-14 | ✓ | `stockLevel` probado; columnas unidades / por confirmar / disponible; sección de SKU huérfanos |

Definición de hecho: código ✓, pruebas ✓, README (Inventario y Meta) ✓, `.env.example` (`STOCK_BAJO`) ✓, métricas y glosario ✓, ADR 0007 ✓. Pendiente: entrega con el dueño (T13).

## Resultado (después de entregar)
Pendiente.
