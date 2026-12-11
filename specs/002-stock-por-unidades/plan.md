# Plan · 002 Stock por unidades

## Enfoque
El stock es un contador por SKU en la tabla de pedidos (ADR 0007). Todo lo que cambia unidades por un pedido ocurre en una
`TransactWrite` junto con el cambio del pedido, con condiciones que impiden negativos y dobles descuentos. El pedido guarda lo
que descontó (`stock: [{ sku, cantidad }]`), así devolver o ajustar es una resta exacta. La disponibilidad se **deriva** al leer
el catálogo (agotado manual **o** 0 unidades) y se refresca con `updateTag("catalog")` solo cuando un SKU cruza el cero.
La lógica de cálculo es pura (`stock-shared.ts`) y tiene pruebas; el acceso a AWS queda en `stock.ts` y `orders.ts`.

## Cambios por área
| Área | Archivo | Cambio |
|---|---|---|
| Identidad | `src/lib/catalog-rows.ts`, `src/lib/catalog.ts` | `variantIdentity()` única para slug, etiqueta e id de presentación; `rowSku()`; `rowsToProducts` la usa |
| Lógica pura | `src/lib/stock-shared.ts` (nuevo) | Tipos, `STOCK_BAJO`, `skuOf`, `orderUnits`, `stockTransition`, `diffUnits`, `stockLevel`, `parseCount` |
| AWS | `src/lib/stock.ts` (nuevo) | Leer stock (lista y por SKU), entrada, ajuste, quitar control, movimientos, aplicar stock a productos |
| Pedidos | `src/lib/orders.ts`, `orders-shared.ts` | `setOrderState` y `updateOrderData` con transacción de stock; campo `stock` en `Order`; resultado `sin_stock` |
| Validación | `src/lib/order-input.ts` | Unidades suficientes al pedir y al editar (contando lo que el pedido ya tenía) |
| Catálogo | `src/lib/catalog.ts`, `src/lib/meta-catalog.ts` | Agotado derivado del stock; `quantity_to_sell_on_facebook` |
| Panel | `src/app/admin/actions.ts` | Movimientos, refresco del catálogo, Meta y aviso después de confirmar/editar |
| Panel | `src/app/admin/inventario/*` (nuevo) | Página, tabla con filtros, entradas/ajustes, conteo con Excel, movimientos |
| Avisos | `src/lib/notify.ts` | `notifyStock()` |
| Pruebas | `vitest`, `src/lib/*.test.ts` | Lógica pura por CA |
| Docs | `vitalquimia/README.md`, `docs/producto/*`, `.env.example` | Manual de Inventario y `STOCK_BAJO` |

## Modelo de datos
```
stock#<sku>   tipo=stock       creado, sku, unidades?:number (sin el campo = sin control), actualizado, actualizadoPor
mov#<iso>#<r> tipo=movimiento  creado, sku, nombre, delta, saldo, motivo(venta|devolucion|edicion|entrada|ajuste|conteo), ref?, nota?, por, expira(2 años)
pedido        + stock?: { sku, cantidad }[]   (presente = unidades descontadas por este pedido)
```
Listados con el índice `por_fecha` (`tipo = stock` / `tipo = movimiento`).

## Transacciones
- **Confirmar** (de un estado no vendido a uno vendido): pedido `SET estado…, stock = :descontado` con condición
  `estado = :previo AND <versión> AND attribute_not_exists(stock)`, y por cada SKU controlado del pedido
  `ADD unidades :-k` con condición `unidades >= :k`.
- **Devolver** (de vendido a *Cancelado*/*Sin respuesta*/*Por confirmar*): pedido `REMOVE stock` con condición
  `estado = :previo AND attribute_exists(stock)`, y `ADD unidades :+k` por SKU que siga controlado.
- **Editar** un pedido con `stock`: la condición de versión de hoy más `ADD` por diferencia (negativos con condición `unidades >= k`).
- Si la transacción se cancela: razón en la posición 0 → conflicto del pedido (como hoy); en otra posición → `sin_stock` con lo que queda.
- Movimientos: se escriben después de la transacción (no caben con 50 líneas en el límite de 100), con `PutItem` en paralelo.
- Permisos: el rol solo tiene `PutItem`, `GetItem`, `UpdateItem` y `Query` (las transacciones se autorizan con esas mismas
  acciones). Por eso no se usan `BatchGet`/`BatchWrite` ni `DeleteItem`: «Dejar sin control» quita el campo `unidades`
  (un ítem sin `unidades` = sin control).

## Concurrencia y fallos
- Dos confirmaciones por la última unidad: la condición `unidades >= k` deja pasar solo una (CA-4).
- Reintento de la misma confirmación: la condición sobre `estado` y `stock` la vuelve conflicto, sin descontar (CA-5).
- Telegram, Meta y el refresco del catálogo corren en `after()` con `try/catch` (CA-13).
- Lectura del stock para la tienda dentro de `getCatalog` con `try/catch`: si falla, se muestra como antes.

## Pruebas
| Qué | Tipo | CA |
|---|---|---|
| `stockTransition` para todas las parejas de estados | Unitaria | CA-2, CA-5, CA-7 |
| `diffUnits` al editar (subir, bajar, agregar, quitar productos) | Unitaria | CA-6 |
| `orderUnits` suma líneas repetidas; `stockLevel` y umbral | Unitaria | CA-2, CA-14 |
| `rowSku` coincide con los ids de `rowsToProducts` | Unitaria | CA-1, CA-9 |
| `parseCount` (vacíos, negativos, decimales, texto) | Unitaria | CA-11 |
| Transacciones contra DynamoDB real | Manual con el dueño (tabla de producción, SKU de prueba) | CA-2…CA-6 |

## Despliegue y reversa
1. Sin cambios de infraestructura: la tabla, el índice y los permisos ya existen (verificado en `infra/iam.tf`: solo se usan
   `PutItem`, `GetItem`, `UpdateItem` y `Query`).
2. Desplegar. Nada cambia hasta que se registren unidades: todo empieza «sin control» (CA-1).
3. Cargar el conteo inicial con la plantilla de Excel (admin).
4. Reversa: borrar los ítems `stock#…` (o «Dejar sin control») vuelve al comportamiento anterior; los pedidos con `stock` no se afectan.
