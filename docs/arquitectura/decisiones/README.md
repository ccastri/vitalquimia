# Decisiones de arquitectura (ADR)

Una decisión por archivo: `NNNN-nombre.md` con la [plantilla](plantilla.md). No se edita una decisión aceptada; si cambia,
se escribe una nueva que la **reemplaza** y la vieja queda con estado «Reemplazada por NNNN».

| # | Decisión | Estado |
|---|---|---|
| [0001](0001-catalogo-s3-fuente-unica.md) | El catálogo en S3 es la única fuente de verdad | Aceptada |
| [0002](0002-una-tabla-dynamodb.md) | Una sola tabla DynamoDB para pedidos, stock e historiales | Aceptada |
| [0003](0003-venta-al-confirmar.md) | La venta existe cuando la tienda confirma | Aceptada |
| [0004](0004-credenciales-sin-llaves.md) | Credenciales de AWS sin llaves (OIDC y SSO) | Aceptada |
| [0005](0005-meta-catalogo-por-api.md) | El catálogo de Meta se sincroniza por API, sin feed público | Aceptada |
| [0006](0006-medicion-pixel-capi.md) | Medición con Píxel + API de Conversiones deduplicados y ROAS real por último clic | Aceptada |
| [0007](0007-stock-en-dynamodb.md) | El stock vive en DynamoDB y se descuenta al confirmar, en la misma transacción | Aceptada |
| [0008](0008-campanas-desde-la-tienda.md) | La tienda crea campañas en Meta, siempre en pausa y desde borradores propios | Aceptada |
