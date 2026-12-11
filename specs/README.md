# Specs

Una carpeta por cambio mediano o grande: `NNN-nombre-corto/` con `spec.md`, y `plan.md` y `tareas.md` cuando corresponda.
Plantillas en [`_plantillas/`](_plantillas). El flujo está en [`docs/agentes/flujo-sdd.md`](../docs/agentes/flujo-sdd.md).

## Índice

| # | Spec | Objetivo | Tamaño | Estado |
|---|---|---|---|---|
| [001](001-integracion-meta/spec.md) | Integración con Meta: catálogo, medición y panel de campañas | O1 | L | Implementada (sin desplegar) |
| [002](002-stock-por-unidades/spec.md) | Stock por unidades para la operación diaria | O3 | L | Implementada (sin desplegar) |
| [003](003-constructor-campanas/spec.md) | Constructor de campañas: borrador, publicar en pausa y activar | O1 | L | Implementada (sin desplegar) |
| [004](004-control-por-nivel/spec.md) | Control por nivel de la pauta: campaña, conjunto y anuncio | O1 | M | Implementada (sin desplegar) |

Ideas sin spec todavía: [`backlog.md`](backlog.md).

## Convenciones

- Numeración consecutiva de tres dígitos; no se reutilizan números.
- El estado se actualiza aquí y en la cabecera de la spec, en el mismo cambio.
- Una spec cerrada no se borra: es el registro de por qué el sistema es como es.
