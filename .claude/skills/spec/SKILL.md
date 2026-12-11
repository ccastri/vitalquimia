---
name: spec
description: Redacta una spec nueva de Vitalquimia (specs/NNN-nombre/spec.md) a partir de una idea, anclada a un objetivo de negocio, con métrica de éxito, alcance y criterios de aceptación verificables. Úsala cuando alguien pida una funcionalidad o cambio mediano o grande, antes de escribir código.
---

# /spec — de una idea a una spec aprobable

Idea recibida: $ARGUMENTS

1. Lee `AGENTS.md`, `docs/producto/objetivos.md`, `docs/producto/metricas.md`, `docs/producto/glosario.md` y `specs/README.md`.
2. Explora el código que toca la idea (solo lectura) para entender cómo funciona hoy. Anota rutas concretas.
3. Elige el objetivo (O1–O5) que mueve. Si no mueve ninguno, dilo y pregunta antes de seguir.
4. Toma el siguiente número libre en `specs/` y crea `specs/NNN-nombre-corto/spec.md` con `specs/_plantillas/spec.md`.
5. Escribe:
   - **Problema** con hechos del código o de los datos agregados (nunca datos personales).
   - **Métrica de éxito** con una definición existente en `metricas.md` (o propón agregarla). Línea base y meta: no las inventes; «por medir» / «por definir».
   - **Alcance** y lo que **no** incluye, con el porqué.
   - **Criterios de aceptación** numerados `CA-n`, en formato Dado/Cuando/Entonces, incluidos concurrencia, roles, fallos de terceros y datos existentes.
   - **Riesgos** y **preguntas abiertas** reales para el dueño.
6. Agrega la fila al índice de `specs/README.md` con estado `Borrador`.
7. Responde al dueño con: el resumen en 5 líneas, las preguntas abiertas y la pregunta «¿Apruebas la spec NNN?». No escribas código.
