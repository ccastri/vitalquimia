# Definición de hecho

Copia esta lista al final de la verificación de una spec y márcala.

## Resultado
- [ ] Cada criterio de aceptación tiene ✓ con evidencia (prueba, comando, captura o consulta), o queda explicado por qué no se pudo verificar y quién lo hará.
- [ ] La spec dice qué métrica se mirará después de entregar y dónde (panel, Meta, consulta).

## Código
- [ ] `npx tsc --noEmit`, `pnpm lint` y `pnpm test` sin errores (en `vitalquimia/`).
- [ ] La lógica nueva que no depende de AWS ni de React tiene pruebas en `vitalquimia/src/**/*.test.ts`.
- [ ] Las acciones del servidor validan sesión y rol (`requireOperator` / `requireAdmin`) y validan cada dato de entrada.
- [ ] Lo concurrente usa escrituras condicionales; los terceros no pueden romper el flujo principal.
- [ ] Sin secretos, datos reales de clientes ni archivos del negocio en el diff (`git status`, `git diff --stat`).

## Documentación
- [ ] `vitalquimia/README.md` actualizado si cambia cómo opera el equipo.
- [ ] `.env.example` actualizado si hay variables nuevas (nombre y para qué, nunca el valor).
- [ ] `docs/producto/metricas.md` y `glosario.md` si cambia una definición; ADR si cambia la arquitectura.
- [ ] `tareas.md` marcado y la spec en estado `Implementada`, con «Decisiones tomadas» al día.

## Entrega (con el dueño)
- [ ] Pasos de despliegue escritos: variables, infraestructura, orden y cómo revertir.
- [ ] Aprobación explícita antes de commit, despliegue o cambios en producción.
