# 0003 · La venta existe cuando la tienda confirma

- **Estado:** Aceptada
- **Fecha:** 2026-12 (documentada el 2026-12-10)

## Contexto
El checkout es contra entrega y se confirma por WhatsApp. Muchos pedidos «Por confirmar» terminan sin respuesta o cancelados.

## Decisión
Un pedido nace *Por confirmar* (`nuevo`). Solo *Confirmado*, *Enviado* y *Entregado* cuentan como venta (`SOLD`). Ese momento
dispara todo lo que depende de una venta real: métricas, evento `Purchase` a Meta y descuento de stock.

## Consecuencias
- El stock no se reserva al crear el pedido: dos pedidos pendientes pueden pedir la última unidad y el segundo en confirmarse
  se bloquea con un mensaje claro (ver 0007).
- Pasar de una venta a *Cancelado* o *Sin respuesta* revierte lo que la confirmación hizo (devuelve stock).
