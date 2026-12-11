# Definiciones de métricas

Una sola definición por número. El código que lo calcula se nombra al lado. Si cambias un cálculo, cambias esta página en el mismo cambio.

## Ventas y pedidos

| Métrica | Definición | Código |
|---|---|---|
| **Pedido** | Solicitud guardada desde el checkout o registrada a mano (`VQ-AAMMDD-XXXX`). No es venta todavía | `src/lib/orders.ts` |
| **Venta** | Pedido en estado *Confirmado*, *Enviado* o *Entregado* (`SOLD`) | `src/lib/order-stats.ts` |
| **Ventas confirmadas** | Suma del `subtotal` de las ventas creadas en el período (COP, sin envío) | `computeStats` |
| **Tasa de confirmación** | Ventas ÷ pedidos recibidos, sin contar los que siguen *Por confirmar* | `computeStats.conversion` |
| **Tiempo en confirmar** | Mediana de horas entre la creación y el primer cambio a *Confirmado* | `computeStats.horasConfirmar` |
| **Ticket promedio** | Ventas confirmadas ÷ número de ventas | `computeStats.ticket` |

Los períodos se cuentan en hora de Colombia (`America/Bogota`).

## Pauta (Meta)

| Métrica | Definición | Fuente |
|---|---|---|
| **Inversión** | Gasto reportado por Meta en el período | API de Marketing → Insights |
| **CPM** | Inversión ÷ impresiones × 1000 | `src/lib/meta-ads.ts` |
| **CTR (enlace)** | Clics en el enlace ÷ impresiones × 100 | ídem |
| **CPC (enlace)** | Inversión ÷ clics en el enlace | ídem |
| **CPA (Meta)** | Inversión ÷ compras que Meta atribuye (ventana de la cuenta, por defecto 7 días clic y 1 día vista) | ídem |
| **ROAS (Meta)** | Valor de compras atribuidas por Meta ÷ inversión | ídem |
| **Pedido desde Meta** | Pedido cuya visita llegó con UTM de Facebook/Instagram, `utm_id` o `fbclid` (último clic pagado, 30 días) | `src/lib/ads-attribution.ts` |
| **ROAS real** | Ventas confirmadas de pedidos desde Meta ÷ inversión | `/admin/campanas` |
| **CPA real** | Inversión ÷ pedidos desde Meta confirmados | `/admin/campanas` |
| **Campaña desde la tienda** | Campaña cuyo id de Meta está guardado en un borrador publicado (`campana#…`) | `src/lib/campaign-drafts.ts` |
| **ROAS de equilibrio** | 1 ÷ margen bruto (`META_MARGEN_BRUTO`). Debajo de este ROAS real la pauta pierde dinero | `breakEvenRoas` |
| **Gasto en anuncios pausados por rendimiento** | Inversión del período de los anuncios que se pausaron desde la tienda, leída del registro de cambios («Pausó el anuncio…») y de Meta. Apoya a O1: muestra que se corta lo que no vende (spec 004) | `/admin/campanas` · registro de cambios |

Las métricas se calculan desde los totales (gasto, impresiones, clics), nunca promediando promedios.
El ROAS de Meta y el ROAS real difieren por diseño: Meta incluye vistas y modela conversiones; la tienda cuenta solo clics y ventas confirmadas.

## Stock

| Métrica | Definición | Código |
|---|---|---|
| **Unidades** | Existencias físicas registradas de una presentación (SKU `slug/variante`). Bajan al confirmar una venta | `src/lib/stock.ts` |
| **Por confirmar** | Unidades en pedidos *Por confirmar* (todavía no descontadas) | `/admin/inventario` |
| **Disponible para vender** | Unidades − Por confirmar (informativo; la tienda bloquea por Unidades) | `/admin/inventario` |
| **Stock bajo** | Unidades ≤ `STOCK_BAJO` (3 por defecto) | `src/lib/stock-shared.ts` |
| **Sin control** | Presentación sin stock registrado: se vende sin límite, como antes del stock | ídem |
