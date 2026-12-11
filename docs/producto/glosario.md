# Glosario

| Término | Significado | En el código |
|---|---|---|
| **Producto** | Un perfume o kit con nombre, casa y para quién. Agrupa presentaciones con el mismo `id` | `Product` (`src/lib/products.ts`) |
| **Presentación / variante** | Cada forma de venta de un producto: «100 ml · Caja», «Cofre». Una fila del catálogo | `Variant`, `CatalogRow` |
| **SKU** | Identificador de una presentación: `slug/variante`, p. ej. `9am-dive/100-ml-caja`. Es el mismo `content_id` del Píxel y el `id` del catálogo de Meta | `skuOf`, `contentId` |
| **Visible / activo** | La presentación aparece en la tienda | columna `activo` |
| **Agotado** | Marca manual: se ve pero no se puede pedir. Con stock, también se considera agotada si tiene 0 unidades | columna `agotado`, `soldOut` |
| **Sin control** | Presentación sin stock registrado: se vende sin límite | ausencia de `stock#…` |
| **Pedido** | Solicitud de compra; nace *Por confirmar* (`nuevo` en la base) | `Order` |
| **Venta** | Pedido confirmado, enviado o entregado | `SOLD` |
| **Confirmar** | La tienda habló con el cliente y el pedido sigue. Es el momento en que se descuenta el stock y se reporta la compra a Meta | `changeOrderState` |
| **Movimiento** | Cambio de stock con motivo: venta, devolución, entrada, ajuste o conteo | `tipo: "movimiento"` |
| **Entrada** | Llegó mercancía: suma unidades | `stock-actions.ts` |
| **Ajuste / conteo** | Se fija el número real después de contar físicamente | ídem |
| **Operador / admin** | Roles del panel. El admin puede todo; el operador gestiona pedidos y entradas de mercancía | `admin-session.ts` |
| **Atribución** | De dónde llegó la visita que terminó en pedido (UTM, `fbclid`) | `Attribution` |
| **CAPI** | API de Conversiones de Meta: eventos enviados desde el servidor | `src/lib/meta-capi.ts` |
| **Borrador de campaña** | Campaña armada en la tienda antes de existir en Meta. Estados: borrador, publicando, publicación incompleta, publicada, descartada | `campana#…` (`src/lib/campaign-drafts.ts`) |
| **Publicar en pausa** | Crear en Meta campaña, conjunto, creativo y anuncio en `PAUSED`; no gasta hasta activarla | `src/lib/meta-publish.ts` |
