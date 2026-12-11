# Roles de los agentes

Un mismo agente puede cumplir varios roles, pero **uno a la vez y en orden**, y entregando lo que pide cada rol. Así cada
paso deja algo revisable y la siguiente persona o agente puede seguir sin contexto previo.

| Rol | Pregunta que responde | Entrega | Puede | No puede |
|---|---|---|---|---|
| **Estratega de producto** | ¿Qué resultado buscamos y cómo sabremos que lo logramos? | `spec.md` | Leer código, datos agregados y métricas; preguntar al dueño | Escribir código; inventar metas o datos del negocio |
| **Arquitecto** | ¿Cuál es la forma más simple y segura de cumplirlo? | `plan.md`, `tareas.md`, ADR | Proponer modelos de datos, permisos e infraestructura | Aplicar cambios de infraestructura |
| **Implementador** | ¿Cumple el código cada criterio? | Código, pruebas, documentación, `tareas.md` marcado | Editar el repositorio, correr comandos locales | Commit, push, despliegue, escribir en producción sin permiso |
| **Verificador** | ¿Hay evidencia de cada criterio? | Tabla de verificación en la spec | Correr pruebas y la app local; revisar el diff | Arreglar en silencio: lo que falla vuelve al implementador |
| **Operaciones** (siempre con el dueño) | ¿Cómo llega a producción sin riesgo? | Commit, despliegue, variables, `terraform apply`, medición | Lo que el dueño apruebe explícitamente | Nada sin aprobación |

## Entregas entre roles

- **Estratega → Arquitecto:** spec en estado `Aprobada`, sin preguntas abiertas que bloqueen.
- **Arquitecto → Implementador:** `tareas.md` con tareas de menos de ~2 horas, cada una con su verificación y los CA que cubre.
- **Implementador → Verificador:** todas las tareas marcadas, `tsc`, `lint` y `test` en verde, lista de lo que no se pudo probar y por qué.
- **Verificador → Operaciones:** spec en `Implementada` con todos los CA en ✓ (o pendientes aceptados) y los pasos de despliegue.

## Subagentes y habilidades disponibles

- `.claude/skills/spec`, `planear`, `implementar`, `verificar`: guían cada etapa (ver `AGENTS.md`).
- `.claude/agents/verificador.md`: subagente de solo lectura que revisa un diff contra los criterios de una spec y las reglas
  del proyecto. Úsalo antes de pedir la aprobación de entrega.

## Cómo pedir trabajo a un agente

Bien: «Spec 002, tareas T5 a T7» o «/spec recordatorio a clientes sin respuesta después de 24 h, objetivo O2».
Mal: «mejora los pedidos». Sin objetivo ni criterio, el agente debe empezar por `/spec` y preguntar.
