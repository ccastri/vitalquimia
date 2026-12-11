# 0007 · El stock vive en DynamoDB y se descuenta al confirmar, en la misma transacción

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Spec relacionada:** specs/002-stock-por-unidades

## Contexto
La operación diaria necesita unidades por presentación. Varias personas confirman pedidos a la vez y el catálogo en S3 se
escribe con ETag: guardar stock ahí causaría conflictos constantes y lecturas viejas por caché.

## Decisión
- Un ítem por SKU en la tabla de pedidos: `id = stock#<sku>`, `tipo = stock`, `unidades`.
- Confirmar un pedido descuenta sus unidades **en la misma transacción** que cambia el estado, con la condición
  `unidades >= cantidad`. Si no alcanza, no se confirma y el operador ve cuántas quedan.
- El pedido guarda lo que descontó (`stock`), así devolverlo al cancelar o ajustar al editar es exacto e idempotente.
- Cada cambio deja un movimiento (`tipo = movimiento`) con motivo, operador y saldo.
- La disponibilidad en la tienda y en Meta **se deriva**: agotado = marca manual **o** stock controlado en 0.
- Una presentación sin ítem de stock está **sin control** y se vende como antes.

## Alternativas descartadas
- Columna en el catálogo de S3: conflictos de ETag con cada venta y caché de la tienda.
- Descontar al crear el pedido: los pedidos sin respuesta bloquearían stock real (ver 0003).
- Tabla nueva: no permitiría transacciones con el pedido sin más infraestructura.

## Consecuencias
- Un pedido tiene máximo 50 líneas: la transacción (1 pedido + 50 SKU) cabe en el límite de 100 de DynamoDB.
- Si cambia el `slug` de un producto o el nombre de una presentación, su SKU cambia y el stock viejo queda huérfano:
  el inventario lo muestra como «SKU sin producto» para trasladarlo con un ajuste.
