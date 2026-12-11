# Documentación de Vitalquimia

| Sección | Para qué sirve | Quién la mantiene |
|---|---|---|
| [`producto/objetivos.md`](producto/objetivos.md) | Hacia dónde va la tienda: objetivos, métricas y metas. Toda spec se ancla a uno | Dueño del negocio |
| [`producto/metricas.md`](producto/metricas.md) | Definición única de cada número (venta, ROAS real, CPA, stock disponible…) | Quien cambia un cálculo |
| [`producto/glosario.md`](producto/glosario.md) | Palabras del dominio con su significado exacto en el código | Todos |
| [`arquitectura/panorama.md`](arquitectura/panorama.md) | Sistemas, datos y flujos principales | Quien cambia la arquitectura |
| [`arquitectura/decisiones/`](arquitectura/decisiones/README.md) | Decisiones de arquitectura (ADR): qué se decidió, por qué y qué se descartó | Quien toma la decisión |
| [`agentes/flujo-sdd.md`](agentes/flujo-sdd.md) | Flujo de trabajo guiado por especificaciones, compuertas y tamaños | — |
| [`agentes/roles.md`](agentes/roles.md) | Roles de los agentes, qué entrega cada uno y qué no puede hacer | — |
| [`agentes/reglas.md`](agentes/reglas.md) | Reglas no negociables, con su porqué | — |
| [`agentes/definicion-de-hecho.md`](agentes/definicion-de-hecho.md) | Lista de verificación para dar algo por terminado | — |
| [`../specs/`](../specs/README.md) | Trabajo en curso y terminado, una carpeta por cambio | Agentes y dueño |
| [`../vitalquimia/README.md`](../vitalquimia/README.md) | Manual de operación del panel y configuración (para el equipo de la tienda) | Quien cambia cómo se opera |
| [`../infra/README.md`](../infra/README.md) | Infraestructura en AWS con Terraform | Quien cambia `infra/` |

Regla: **la documentación cambia en el mismo cambio que el código.** Un PR que cambia cómo se opera, una métrica o la
arquitectura y no toca estos archivos no está terminado.
