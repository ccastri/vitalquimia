---
name: implementar
description: Implementa las tareas de una spec de Vitalquimia una por una, verificando cada una, sin commit ni despliegue. Úsala cuando una spec tiene plan.md y tareas.md listos.
---

# /implementar — tarea por tarea

Spec y tareas: $ARGUMENTS (p. ej. `002` o `002 T3-T5`)

Reglas: `AGENTS.md` y `docs/agentes/reglas.md`. Nada de commit, push, despliegue ni escrituras en producción sin aprobación explícita.

1. Lee `spec.md`, `plan.md` y `tareas.md`. Cambia el estado de la spec a `En curso`.
2. Para cada tarea pendiente, en orden:
   - Implementa solo lo que pide la tarea, con el estilo del código vecino (español, identificadores cortos, comentarios del porqué).
   - Escribe o actualiza las pruebas de la lógica pura (`vitalquimia/src/**/*.test.ts`), nombrando el CA: `it("CA-3: …")`.
   - Corre su verificación. Si falla, arréglalo antes de seguir.
   - Marca `[x]` en `tareas.md`.
3. Si algo contradice la spec o falta una decisión, anótalo en «Decisiones tomadas». Si cambia alcance, costo o riesgo, para y pregunta.
4. Al final, en `vitalquimia/`: `npx next typegen` (si hay rutas nuevas), `npx tsc --noEmit`, `pnpm lint`, `pnpm test`.
5. Reporta: tareas hechas, lo que no se pudo probar y por qué, y sigue con `/verificar`.
