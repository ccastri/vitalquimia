# 0008 · La tienda crea campañas en Meta, siempre en pausa y a partir de borradores propios

- **Estado:** Aceptada
- **Fecha:** 2026-12-11
- **Spec relacionada:** specs/003-constructor-campanas

## Contexto
Hasta la spec 001 la tienda solo operaba campañas (leer, pausar, activar, presupuesto). Crear campañas a mano en el
Administrador de anuncios deja anuncios sin parámetros de URL (sin ROAS real) y permite pautar presentaciones agotadas.
Los borradores del Administrador de anuncios no son visibles por la API de Marketing.

## Decisión
Los borradores viven en la tienda (ítems `campana#…` en la tabla única, ADR 0002). La tienda publica en Meta campaña,
conjunto, creativo y anuncios **siempre en `PAUSED`**, paso a paso y guardando cada id para poder reanudar sin duplicar, y
activa en un paso aparte con confirmación y nueva revisión de stock. Solo escribe en la cuenta `META_AD_ACCOUNT_ID` y con la
página `META_PAGE_ID`. Fuera de producción no escribe en Meta salvo `META_ADS_SANDBOX=1`.

## Alternativas descartadas
- Usar los borradores de Meta (`addrafts`): no están disponibles en la API pública.
- Publicar activo: un error de configuración gasta dinero sin una segunda mirada.
- Cola o tarea en segundo plano: más infraestructura; la publicación cabe en una acción del servidor.

## Consecuencias
- El token del usuario del sistema necesita la página asignada con permiso de anuncios.
- Editar una campaña ya publicada se hace en el Administrador de anuncios; la tienda solo pausa, activa y cambia presupuesto.
- Un cambio de la API de Marketing obliga a ajustar `buildMetaPayloads` (función pura con pruebas).
