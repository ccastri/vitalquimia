---
name: verificar
description: Verifica una spec de Vitalquimia criterio por criterio con evidencia (pruebas, comandos, app local, revisión del diff) y completa la tabla de verificación y la definición de hecho. Úsala antes de pedir aprobación para commit o despliegue.
---

# /verificar — evidencia por criterio

Spec: $ARGUMENTS

1. Lee la spec y `docs/agentes/definicion-de-hecho.md`.
2. En `vitalquimia/`: `npx tsc --noEmit`, `pnpm lint`, `pnpm test`. Copia el resumen del resultado, no todo el log.
3. Para cada `CA-n`, busca evidencia: una prueba que lo nombre, una comprobación en la app local (`pnpm dev`), o una revisión del
   código citando `archivo:línea`. Si necesita producción o credenciales que no hay, márcalo «⏳ pendiente» y di quién y cómo lo verifica.
4. Pide al subagente `verificador` una revisión independiente del diff contra la spec y las reglas, y considera sus hallazgos.
5. Revisa el diff: sin secretos, sin datos de clientes, sin archivos ignorados (`git status`).
6. Completa la tabla «Verificación» de la spec y la lista de la definición de hecho. Si todo está ✓ o aceptado, estado `Implementada`.
7. Reporta al dueño en pocas líneas: qué quedó verificado, qué está pendiente y la pregunta de entrega
   (por ejemplo: «¿Hago el commit de la spec 002 y despliego a producción?»).
