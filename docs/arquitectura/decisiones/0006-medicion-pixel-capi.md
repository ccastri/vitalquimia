# 0006 · Medición con Píxel + API de Conversiones, y ROAS real por último clic

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Spec relacionada:** specs/001-integracion-meta

## Decisión
- El Píxel envía la navegación y el embudo; el servidor envía `InitiateCheckout` (al crear el pedido, mismo `event_id` que el
  navegador) y `Purchase` (al confirmar, una vez por pedido, marcado con `metaCompra`).
- Los datos del cliente viajan cifrados con SHA-256; IP, agente y cookies de Meta se borran al anonimizar el pedido.
- La tienda guarda en cada pedido la atribución de último clic (cookie `vq_attr`, 30 días) y calcula el **ROAS real** con
  ventas confirmadas, al lado del ROAS que reporta Meta.

## Consecuencias
- Los anuncios deben llevar los parámetros de URL del panel; sin ellos el pedido queda «desde Meta sin campaña».
- Fuera de producción no se envían eventos salvo con `META_TEST_EVENT_CODE`.
