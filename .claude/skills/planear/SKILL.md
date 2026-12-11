---
name: planear
description: Convierte una spec aprobada de Vitalquimia en plan técnico (plan.md) y tareas verificables (tareas.md), y propone un ADR si cambia la arquitectura. Úsala después de que el dueño aprueba una spec.
---

# /planear — de la spec al plan

Spec: $ARGUMENTS (número o carpeta en `specs/`)

1. Lee la spec completa, `docs/arquitectura/panorama.md`, las ADR de `docs/arquitectura/decisiones/` y `docs/agentes/reglas.md`.
   Si la spec tiene preguntas abiertas que bloquean, para y pregúntalas.
2. Lee el código que vas a cambiar. Si usas una API de Next.js que no conoces bien, lee `vitalquimia/node_modules/next/dist/docs/`.
3. Escribe `plan.md` con `specs/_plantillas/plan.md`: el enfoque más simple que cumple todos los CA; tabla de archivos; modelo de
   datos con condiciones y transacciones; concurrencia y fallos de terceros; pruebas por CA; despliegue y reversa.
4. Si cambia la arquitectura (datos nuevos, almacenamiento, terceros, permisos), escribe la ADR en `docs/arquitectura/decisiones/`
   con la plantilla y agrégala al índice.
5. Escribe `tareas.md`: tareas de menos de ~2 horas, en orden de dependencias, cada una con los CA que cubre y su verificación concreta.
   La última tarea siempre es documentación (README de operación, `.env.example`, métricas, glosario).
6. Cambia el estado de la spec a `Aprobada` (si no lo estaba) y avisa: tamaño L o cambios de infraestructura o producción → pide
   revisión del plan (compuerta G2) antes de implementar.
