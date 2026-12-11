# 004 · Control por nivel de la pauta: campaña, conjunto y anuncio

- **Estado:** Implementada (sin desplegar)
- **Objetivo:** O1 — Pauta rentable
- **Tamaño:** M
- **Dueño:** dueño de Vitalquimia
- **Fecha:** 2026-12-11

## Problema
Hoy la tabla de `/admin/campanas` solo controla la **campaña**: activar, pausar y presupuesto diario
(`CampaignTable.tsx`, `changeCampaignStatus` en `app/admin/campanas/actions.ts`). Meta tiene tres niveles y solo
entrega si los tres están encendidos. Por eso, en las pruebas del 2026-12-11:

- La campaña se activó desde la tienda y no salió, porque el anuncio estaba en pausa. Solo se veía en el
  Administrador de anuncios.
- Al pausar desde la tienda, el conjunto y el anuncio quedaron encendidos con la entrega «Campaign off». El dueño
  creyó que la pausa no había funcionado.
- No se puede apagar desde la tienda un anuncio que gasta mucho y vende poco, que es la decisión diaria que más
  mueve el ROAS. Tampoco se puede cambiar el presupuesto de las campañas que lo tienen en el conjunto: es el caso
  de las campañas «con la configuración recomendada» de Meta, y la tienda solo dice «En los conjuntos».
- La tabla es una sola fila de cifras por campaña, sin jerarquía ni miniaturas, y se ve genérica. Cuesta saber
  qué está saliendo y qué no.

Ya se muestra un conteo «Conjuntos x/y · Anuncios x/y» con el botón «Encenderlos» (cambio S del mismo día). Esta
spec lo reemplaza por el control completo.

## Resultado esperado y métrica
- **Métrica de éxito:** ROAS real y CPA real por campaña (`docs/producto/metricas.md`). Se agrega a `metricas.md`
  una métrica de apoyo: **gasto en anuncios pausados desde la tienda por bajo rendimiento**, leída del registro
  de cambios.
- **Línea base:** por medir. La cuenta aún no tiene gasto real.
- **Meta:** por definir con el dueño (P3).

## Alcance
**Incluye:**
- **Jerarquía desplegable.** Cada campaña se abre y muestra sus conjuntos, y cada conjunto sus anuncios. Cada
  fila tiene su propio interruptor y su estado efectivo con icono y palabra («● Saliendo», «❚❚ Pausado»,
  «⏸ Campaña apagada», «… En revisión», «✕ Rechazado»).
- **Interruptor en cada nivel** (activar o pausar), con confirmación y registro de cambios. Al pausar un
  anuncio o un conjunto, la tienda avisa si con eso la campaña se queda sin nada que mostrar.
- **Presupuesto diario editable** donde viva: en la campaña o en el conjunto. Usa el mismo tope
  `META_MAX_DAILY_BUDGET` y la misma protección contra cambios simultáneos.
- **Métricas por fila** (inversión, CTR, CPC, compras, CPA, ROAS de Meta) en el período elegido, y **miniatura
  del anuncio**.
- **Carga a demanda.** Conjuntos y anuncios se piden a Meta solo al abrir una campaña, con una o dos llamadas.
  Así se cuida el límite de llamadas por cuenta que se alcanzó el 2026-12-11.
- **Rediseño visual** de la sección de campañas, dentro de la marca (colores y tipografías de la tienda):
  - tarjeta por campaña con nombre, objetivo, estado y una franja de «salud»: saliendo / no sale y por qué;
  - jerarquía con sangría y línea guía;
  - cifras clave grandes y el resto secundarias;
  - en el celular, tarjetas apiladas en lugar de una tabla de 1.180 px de ancho.

**No incluye** (y por qué):
- **Editar segmentación, textos, imágenes o fechas de conjuntos y anuncios existentes.** Es el trabajo del
  constructor (spec 003) o del Administrador de anuncios, y es lo más riesgoso de tocar.
- **Crear, duplicar o borrar conjuntos y anuncios sueltos.** Igual que el punto anterior.
- **Presupuesto total (lifetime) y pujas.** Se muestran, pero solo se cambian en Meta.
- **Reglas automáticas** (por ejemplo «pausar si el CPA pasa de X»). Para eso primero hace falta medir con
  gasto real.

## Historias
- Como **administrador**, quiero ver qué anuncios están saliendo y cuáles no, y por qué, sin abrir el
  Administrador de anuncios.
- Como **administrador**, quiero apagar un anuncio que gasta sin vender y dejar encendidos los demás, para
  mover el presupuesto a lo que funciona.
- Como **administrador**, quiero cambiar el presupuesto de un conjunto desde la tienda, con el mismo tope que
  el de las campañas.

## Criterios de aceptación
- **CA-1** Dado un administrador en `/admin/campanas`, cuando abre una campaña, entonces ve sus conjuntos y, en
  cada uno, sus anuncios con miniatura. Cada fila muestra nombre, interruptor, estado efectivo con icono y
  palabra, presupuesto (si lo tiene en ese nivel) y las métricas del período.
- **CA-2** Dada la página recién cargada, cuando no se ha abierto ninguna campaña, entonces la tienda no pide a
  Meta ni conjuntos ni anuncios. Al abrir una campaña hace como máximo 2 llamadas, y al cerrarla y volver a
  abrirla sin recargar no vuelve a pedir.
- **CA-3** Dado un conjunto o un anuncio, cuando el administrador lo activa o lo pausa y confirma, entonces
  Meta queda con ese estado, se registra «Pausó/Activó el anuncio «nombre» (campaña «nombre»)» y la fila muestra
  el estado nuevo sin recargar la página entera.
- **CA-4** Dado que se va a pausar el único conjunto o el único anuncio encendido de una campaña activa, cuando
  el administrador pulsa pausar, entonces la confirmación avisa que la campaña dejará de mostrarse.
- **CA-5** Dada una campaña activa con conjunto y anuncio encendidos y entrega «Saliendo», cuando se mira la
  franja de salud, entonces dice «● Saliendo». Si algún nivel está apagado, en revisión o rechazado, dice
  «⚠ No sale» y qué nivel lo impide, con el estado efectivo que da Meta.
- **CA-6** Dado un conjunto con presupuesto diario, cuando el administrador lo cambia, entonces se aplican las
  mismas reglas que en la campaña: mínimo, tope `META_MAX_DAILY_BUDGET`, aviso de subida y rechazo si alguien
  lo cambió mientras tanto. Además queda registrado.
- **CA-7** Dado un id de conjunto o de anuncio, cuando llega a la acción del servidor, entonces se verifica que
  pertenece a la cuenta publicitaria configurada antes de cambiar nada. Un id de otra cuenta se rechaza.
- **CA-8** Dado un operador que no es administrador, cuando llama a cualquiera de estas acciones, entonces se
  rechaza, igual que hoy.
- **CA-9** Dado que Meta responde con límite de llamadas, cuando se abre una campaña o se cambia algo,
  entonces se muestra «⏳ Meta pidió una pausa…» en esa fila, sin romper el resto de la página.
- **CA-10** Dado un celular de 390 px de ancho, cuando se abre la sección de campañas, entonces se ven tarjetas
  apiladas legibles, sin desplazamiento horizontal, y los interruptores tienen un área táctil de al menos
  44 px.
- **CA-11** Dado cualquier estado, cuando se muestra, entonces lleva icono y palabra (no solo color), y los
  interruptores tienen etiqueta accesible («Pausar anuncio «nombre»»).

## Datos, permisos y privacidad
No se guardan datos nuevos, salvo las entradas del registro de cambios (tipo `pauta`, ya existente, 2 años).
Solo lo ve el rol administrador. A Meta no se envían datos de clientes. Las miniaturas se muestran con la URL
que da Meta, sin copiarlas a S3.

## Riesgos
| Riesgo | Mitigación |
|---|---|
| Más llamadas a Meta y nuevo bloqueo por límite | Carga a demanda (CA-2), expansión de campos en una sola llamada, aviso por fila (CA-9) |
| Encender por error un anuncio que se había apagado por malo | Confirmación con nombre y nivel; registro de cambios |
| Cambio simultáneo en el Administrador de anuncios | Se lee el estado actual antes de escribir; si ya está así no se escribe; el presupuesto usa «visto antes» |
| Las URL de miniatura de Meta caducan | Se piden en cada apertura, no se guardan |

## Preguntas abiertas
- [ ] **P1** ¿El rediseño aplica solo a la sección de campañas, o también a «Anuncios con más inversión» y a
  los indicadores de arriba? Propuesta: toda la página `/admin/campanas`, y «Anuncios con más inversión»
  desaparece porque queda dentro de cada campaña.
- [ ] **P2** ¿Tienes una referencia visual que te guste (captura de otra herramienta, colores, estilo), o
  propongo yo dentro de la marca actual?
- [ ] **P3** ¿Meta para la métrica de apoyo (por ejemplo, revisar y apagar los anuncios con CPA mayor a X cada
  semana)?

## Decisiones tomadas
- (2026-12-11) Aprobada por el dueño («Procede») sin responder P1–P3. Por defecto: P1 se rediseña la sección de
  campañas y se quita «Anuncios con más inversión» (queda dentro de cada campaña); los indicadores de arriba se
  quedan. P2: diseño propuesto dentro de la marca. P3: por definir.
- (2026-12-11) Las acciones de conjunto y anuncio no recargan la página entera (serían ~5 llamadas a Meta): la
  tarjeta actualiza su fila. La moneda de la cuenta se lee una vez por instancia (`accountCurrency`).
- (2026-12-11) Pausar la campaña no apaga sus conjuntos y anuncios: así vuelve a salir con un solo clic. La
  franja de salud explica el «Campaign off».

## Verificación
| CA | Resultado | Evidencia |
|---|---|---|
| CA-1 | ✅ código y lectura real | `getCampaignTree` contra la cuenta real (solo lectura): conjunto con presupuesto, anuncio con miniatura y cuenta comprobada; `CampaignBoard.tsx` |
| CA-2 | ✅ código | Sin llamadas al cargar (estados por expansión de campos en la llamada de campañas); al abrir, 2 llamadas (`getCampaignTree`); `toggleOpen` carga solo si no hay árbol. Se quitó `getTopAds` (una llamada menos por recarga) |
| CA-3 | ⏳ falta prueba real | `changeChildStatus` + registro; la fila se actualiza con `conCambios` (probado). Pendiente pausar/activar un anuncio real |
| CA-4 | ✅ prueba | `dejaSinNada` en `campaign-children.test.ts` |
| CA-5 | ✅ prueba | `salud` en `campaign-children.test.ts` (sale, campaña, conjuntos, anuncios, revisión, rechazo, sin anuncios) |
| CA-6 | ⏳ falta prueba real | `changeAdsetBudget` con `budgetProblem` y `applyBudget` (mismas reglas que la campaña) |
| CA-7 | ✅ código | `ownObject` compara `account_id`; `loadCampaignTree` rechaza si un conjunto es de otra cuenta |
| CA-8 | ✅ código | Cada acción empieza con `requireAdmin()` |
| CA-9 | ✅ código | `fail` e `isRateLimit`: aviso ⏳ en la fila o en el árbol, con «Reintentar» |
| CA-10 | ⏳ falta revisión visual | Tarjetas en una columna, cifras en 2 columnas en celular, interruptores `min-h-11 min-w-11` |
| CA-11 | ✅ código | `StatusChip` con icono y palabra; `role="switch"` con `aria-label` por nivel y nombre |

`npx tsc --noEmit`, `pnpm lint`, `pnpm test` (57 pasan) y `pnpm build` en verde.

## Resultado (después de entregar)
