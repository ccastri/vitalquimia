# 0002 · Una sola tabla DynamoDB para pedidos, stock e historiales

- **Estado:** Aceptada
- **Fecha:** 2026-12 (documentada el 2026-12-10)

## Contexto
Pedidos, marcas de reintento, intentos de inicio de sesión, historial del catálogo, registro de pauta y stock necesitan
escrituras atómicas y consultas por fecha. Cada tabla nueva exige Terraform, permisos IAM y una variable más.

## Decisión
Todo vive en `vitalquimia-pedidos` (`PEDIDOS_TABLE`). Cada ítem tiene `id` (llave) y `tipo`, y los que se listan por fecha
llevan `creado` para el índice `por_fecha` (`tipo` + `creado`). Prefijos de `id`: `VQ-…` pedido, `intento#…`, `stock#<sku>`,
`mov#…`, `catalogo#…`, `pauta#…`. Lo temporal usa TTL en `expira`.

## Alternativas descartadas
- Una tabla por entidad: más infraestructura y permisos sin ganancia a este volumen.

## Consecuencias
- Transacciones entre entidades (pedido + stock) son posibles porque están en la misma tabla.
- Toda consulta filtra por `tipo`: nunca se hace `Scan` sin filtro.
- Los datos personales solo están en ítems `pedido`; la anonimización solo toca esos.
