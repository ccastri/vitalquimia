# Flujo de desarrollo guiado por especificaciones (SDD)

La spec es el contrato: dice **qué** resultado se busca y **cómo se comprueba**. El código es una forma de cumplirla.
Un agente que no puede señalar el criterio de aceptación que está cumpliendo está trabajando sin rumbo.

## Etapas y compuertas

```
 Idea ──► 1. Spec ──[G1 dueño aprueba]──► 2. Plan + tareas ──[G2 si es L]──► 3. Implementación
                                                                                  │
 6. Medición ◄──[G4 dueño aprueba entrega]── 5. Entrega ◄── 4. Verificación ◄─────┘
     │                                                         [G3 todos los criterios con evidencia]
     └──► resultado vs meta en la spec → ideas nuevas al backlog
```

| Etapa | Entregable | Compuerta para seguir |
|---|---|---|
| 1. Spec | `spec.md` con objetivo (O1–O5), métrica, alcance, criterios de aceptación y preguntas abiertas | **G1**: el dueño la aprueba, o responde las preguntas abiertas. Si dijo «hazlo» y las preguntas tienen una respuesta razonable, el agente decide, lo deja escrito en «Decisiones tomadas» y sigue |
| 2. Plan | `plan.md` (diseño, archivos, datos, riesgos, pruebas, despliegue y reversa) y `tareas.md` | **G2** (solo tamaño L o si toca datos de producción o infraestructura): el dueño revisa el plan |
| 3. Implementación | Código y documentación, tarea por tarea, con `tareas.md` marcado | Cada tarea pasa su verificación antes de la siguiente |
| 4. Verificación | Tabla de criterios en la spec: ✓ / ✕ con evidencia | **G3**: todo ✓, o lo pendiente explicado y aceptado |
| 5. Entrega | Commit, despliegue, variables, `terraform apply` | **G4**: siempre con aprobación explícita del dueño |
| 6. Medición | Resultado en la sección «Resultado» de la spec | — |

## Tamaños

| Tamaño | Ejemplos | Qué lleva |
|---|---|---|
| **S** | Texto, estilo, un error puntual, sin cambios de datos | Directo. El commit dice qué y por qué |
| **M** | Una pantalla, un flujo nuevo sin cambio de modelo de datos | Spec + tareas |
| **L** | Modelo de datos, dinero, stock, terceros (Meta, AWS), seguridad | Spec + plan + tareas + ADR si cambia la arquitectura |

## Estados de una spec

`Borrador` → `Aprobada` → `En curso` → `Implementada` (verificada, sin desplegar) → `En producción` → `Medida` → `Cerrada`
También: `Pausada` o `Descartada`, con el motivo. El estado vive en la cabecera de `spec.md` y en [`specs/README.md`](../../specs/README.md).

## Cómo escribir buenos criterios de aceptación

- Uno por comportamiento observable, numerado (`CA-1`, `CA-2`…), para poder citarlo en tareas, pruebas y commits.
- Formato: **Dado** el contexto, **cuando** pasa algo, **entonces** el resultado observable.
- Verificable por alguien que no leyó el código: qué se ve en pantalla, qué queda en la base, qué responde Meta.
- Incluye los casos difíciles: concurrencia, error de un tercero, permisos de rol y datos viejos.
- Nada de «funciona bien» ni «es rápido» sin número.

## Trazabilidad

- Cada tarea cita los criterios que cubre: `T3 (CA-2, CA-5)`.
- Las pruebas nombran el criterio en su descripción: `it("CA-3: devuelve el stock al cancelar…")`.
- El commit cita la spec: `stock: descuento al confirmar (spec 002, CA-2…CA-4)`.

## Cuando la realidad no coincide con la spec

No se improvisa en silencio. Si al implementar aparece algo que la spec no cubre o que la contradice:
1. Se anota en «Decisiones tomadas» de la spec (qué, por qué, alternativa descartada).
2. Si cambia el alcance, el costo o el riesgo de forma notable, se para y se pregunta al dueño.
