# Objetivos de la tienda

Cada spec dice qué objetivo mueve y con qué métrica se sabrá si funcionó. Si un trabajo no mueve ninguno, no se hace
(o se agrega aquí un objetivo nuevo con el dueño).

> **Metas por definir.** Las metas numéricas las fija el dueño del negocio con datos reales; los agentes no las inventan.
> Mientras una meta diga «por definir», la spec registra la línea base (el valor de hoy) y el resultado después de entregar.

| Id | Objetivo | Métrica principal ([definiciones](metricas.md)) | Métricas de apoyo | Línea base | Meta |
|---|---|---|---|---|---|
| **O1** | **Pauta rentable**: cada peso en Meta vuelve con margen | ROAS real | CPA real, CPM, CTR, CPC, % de pedidos con campaña reconocida | Medir desde el primer mes con `/admin/campanas` | Por definir |
| **O2** | **Convertir solicitudes en ventas**: que los pedidos «Por confirmar» terminen confirmados, rápido | Tasa de confirmación | Mediana de horas en confirmar, % sin respuesta, % cancelados | `/admin/resumen` | Por definir |
| **O3** | **Catálogo y stock confiables**: una sola fuente de verdad, sin vender lo que no hay | Pedidos confirmados que no se pudieron surtir | Productos visibles sin foto, diferencias de conteo físico, días con agotados que tenían pauta | Medir desde que se active el stock | 0 sin surtir |
| **O4** | **Operación segura y legal** | Incidentes (fugas de datos o secretos, pérdida de pedidos) | Pedidos anonimizados a tiempo, revisiones en `/admin/estado` en verde | 0 | 0 |
| **O5** | **Experiencia de compra** que convierte | Visitas → pedidos (Píxel/GA4) | LCP, INP y CLS en celular, ticket promedio | Por medir | Por definir |

## Prioridad actual

1. **O3**: stock por unidades para la operación diaria ([spec 002](../../specs/002-stock-por-unidades/spec.md)).
2. **O1**: integración con Meta en producción y medición del ROAS real ([spec 001](../../specs/001-integracion-meta/spec.md)).
3. **O2**: lo que salga de medir la tasa de confirmación (por ejemplo, recordatorios a clientes sin respuesta).

El orden lo decide el dueño. Cuando cambie, se actualiza esta sección y el [backlog](../../specs/backlog.md).
