# 003 · Constructor de campañas: armar en la tienda, publicar en pausa y activar con control

- **Estado:** Implementada (sin desplegar)
- **Objetivo:** O1 — Pauta rentable (apoya O3: no pautar lo que no hay)
- **Tamaño:** L (ADR nuevo: la tienda pasa de operar campañas a crearlas en Meta)
- **Dueño:** dueño de Vitalquimia
- **Fecha:** 2026-12-11

## Problema
Hoy `/admin/campanas` solo **opera** campañas que ya existen: lee métricas, pausa, activa y cambia el presupuesto diario
(`src/app/admin/campanas/actions.ts`, `src/lib/meta-ads.ts`). Para crear una campaña hay que ir al Administrador de anuncios y, a mano:
- copiar los parámetros de URL que muestra el panel (`URL_TAGS` en `page.tsx`). Si se olvidan, el pedido no se asocia a su campaña y el **ROAS real** pierde datos;
- elegir el producto y el precio sin ver el stock. Se puede pautar una presentación agotada o sin control de stock;
- elegir el evento de optimización, el público y el presupuesto sin la regla de tope `META_MAX_DAILY_BUDGET`, que solo se aplica a los cambios hechos desde la tienda.

Esto cuesta inversión en anuncios que no se pueden medir o que llevan a productos que no se pueden vender, y hace que cada campaña se arme distinto.
Es la segunda fase prevista en la [spec 001](../001-integracion-meta/spec.md) (botón «Promocionar» del [backlog](../backlog.md)).

## Resultado esperado y métrica
- **Métrica de éxito:** % de la inversión del período en campañas creadas desde la tienda que llegan con atribución reconocida (**Pedido desde Meta** con `utm_id`), visto en `/admin/campanas`.
- **Apoyo:** ROAS real y CPA real por campaña creada desde la tienda; días con pauta activa sobre presentaciones agotadas (O3); tiempo de armado de una campaña (de borrador a publicada).
- **Línea base:** por medir (hoy no se distingue qué campañas tienen los parámetros bien puestos).
- **Meta:** por definir con el dueño.

Propuesta para `docs/producto/metricas.md`: **Campaña desde la tienda**: campaña cuyo id de Meta está guardado en un borrador publicado (`campana#…`).

## Alcance
**Incluye:**
- **Borradores** en `/admin/campanas/nueva` y `/admin/campanas/borradores/[id]` (solo admin), guardados en DynamoDB. Se pueden crear, editar, duplicar y descartar. El borrador tiene:
  - **objetivo:** «Ventas» (anuncio de imagen o carrusel de productos elegidos) o «Catálogo Advantage+» (anuncios dinámicos con un conjunto de productos del catálogo de Meta);
  - **evento de optimización** (pregunta abierta P1);
  - **presupuesto diario** a nivel de campaña, entre el mínimo y `META_MAX_DAILY_BUDGET`, y la fecha de inicio (y de fin, opcional);
  - **público:** Colombia o los departamentos y ciudades a los que se envía, rango de edad, género opcional y público Advantage+ activado por defecto. Ubicaciones automáticas;
  - **creativo:** de 1 a 10 presentaciones del catálogo (foto JPG de `productos/meta/` en S3, nombre y precio que se leen del catálogo en el servidor), texto principal, titular, descripción y botón («Comprar», «Más información», «Enviar mensaje»);
  - **destino:** la página del producto (o la tienda en un carrusel) con los parámetros de URL puestos **automáticamente**.
- **Vista previa** dentro de la tienda: cómo se verá el anuncio (aproximación propia, no la de Meta) y el resumen de la estructura campaña → conjunto → anuncios.
- **Revisión antes de publicar** (checklist que bloquea), calculada en el servidor:
  - cada presentación es visible, tiene foto para Meta, no está agotada y tiene unidades o es *sin control* (advertencia);
  - el producto existe en el catálogo de Meta con el mismo SKU (para «Catálogo Advantage+»);
  - el presupuesto está dentro del tope; los textos están dentro de los límites de Meta;
  - los parámetros de URL están presentes; el Píxel, la página y la cuenta están configurados (`/admin/estado`).
- **Publicar:** crea en Meta, **todo en estado PAUSADO**, la campaña, el conjunto de anuncios, las imágenes o el conjunto de productos, el creativo y los anuncios. Guarda cada id de Meta en el borrador a medida que lo crea, para que un reintento continúe donde quedó y no duplique nada.
- **Activar:** desde el borrador publicado o desde la tabla actual, con confirmación (reutiliza `changeCampaignStatus`). Antes de activar se repite la revisión de stock.
- **Registro:** cada publicación, reintento, activación y descarte queda en el registro de pauta (`logAdsChange`).
- **Estado del sistema:** `/admin/estado` revisa `META_PAGE_ID`, la cuenta de Instagram y que el token pueda usar la página.
- Variables nuevas en `.env.example` y en la sección Meta de `vitalquimia/README.md`: `META_PAGE_ID` y `META_INSTAGRAM_ID` (opcional).

**No incluye** (y por qué):
- **Videos y creativos subidos desde el computador:** el video requiere carga y procesamiento por partes. En la primera versión los creativos salen del catálogo; los videos se siguen armando en el Administrador de anuncios.
- **Editar en la tienda una campaña ya publicada** (público, textos): Meta reinicia el aprendizaje y hay muchos casos de conflicto. Después de publicar, solo se pausa, se activa y se cambia el presupuesto (como hoy); el resto se edita en el Administrador de anuncios.
- **Campañas de mensajes a WhatsApp, Advantage+ de ventas en modo automático y pruebas A/B:** fase siguiente, después de medir las primeras campañas.
- **Reglas automáticas** (pausar por ROAS o por agotado): solo una advertencia en el panel. Pausar solo cuando se agota algo queda como idea en el backlog.
- **Varias cuentas publicitarias:** solo la de `META_AD_ACCOUNT_ID`.

## Historias
- Como **admin**, quiero armar una campaña con productos del catálogo y dejarla en borrador para revisarla con calma antes de gastar.
- Como **admin**, quiero que la tienda ponga los parámetros de URL y verifique el stock para no perder la medición ni pautar lo que no hay.
- Como **admin**, quiero publicarla en pausa y revisarla en el Administrador de anuncios antes de activarla, para que nada gaste dinero sin que yo lo decida.

## Criterios de aceptación
- **CA-1** Dado un operador que no es admin, cuando abre `/admin/campanas/nueva` o llama a cualquier acción de borradores, entonces recibe el rechazo de `requireAdmin` y no se guarda nada.
- **CA-2** Dado un admin, cuando crea un borrador con objetivo, presupuesto, público y de 1 a 10 presentaciones, entonces se guarda con estado «Borrador», con autor y fecha, y aparece en la lista de borradores con estado en icono y palabra.
- **CA-3** Dado un borrador, cuando el navegador envía un precio, nombre o foto distintos a los del catálogo, entonces el servidor los ignora: precio, nombre, foto y URL se leen del catálogo al guardar y otra vez al publicar.
- **CA-4** Dado un presupuesto menor que el mínimo o mayor que `META_MAX_DAILY_BUDGET`, cuando se guarda o se publica, entonces se rechaza con un mensaje que dice el límite.
- **CA-5** Dado un borrador abierto por dos admins, cuando ambos guardan, entonces el segundo recibe «El borrador cambió mientras tanto. Recarga la página» (escritura condicional por versión) y no pisa el cambio del primero.
- **CA-6** Dado un borrador con una presentación agotada, oculta, sin foto para Meta o (en «Catálogo Advantage+») que no está en el catálogo de Meta, cuando se revisa, entonces la revisión la marca como bloqueante con su motivo y el botón «Publicar en pausa» queda deshabilitado; una presentación *sin control* se muestra como advertencia, no bloquea.
- **CA-7** Dado un borrador revisado, cuando el admin confirma «Publicar en pausa», entonces Meta recibe la campaña, el conjunto, el creativo y los anuncios con `status=PAUSED`, la URL de destino de cada anuncio lleva los parámetros de `URL_TAGS`, y el borrador pasa a «Publicada en pausa» con los ids de Meta y el enlace al Administrador de anuncios.
- **CA-8** Dado un fallo de Meta a la mitad de la publicación (por ejemplo, el creativo es rechazado), cuando termina la acción, entonces el borrador queda «Publicación incompleta» con el error de Meta legible, los objetos ya creados siguen en pausa y sus ids guardados, y «Reintentar» continúa desde el paso que falló sin crear duplicados.
- **CA-9** Dado que dos admins pulsan «Publicar» a la vez sobre el mismo borrador, cuando se procesa, entonces solo una publicación avanza (bloqueo condicional en DynamoDB) y la otra recibe «Ya se está publicando».
- **CA-10** Dado un borrador publicado, cuando el admin pulsa «Activar» y confirma, entonces se repite la revisión de stock; si ahora hay bloqueantes no se activa y se dice por qué; si no, la campaña, el conjunto y los anuncios quedan activos y el cambio queda en el registro de pauta.
- **CA-11** Dada cualquier acción que escribe en Meta (publicar, reintentar, activar), cuando se ejecuta, entonces solo actúa sobre la cuenta `META_AD_ACCOUNT_ID` y la página `META_PAGE_ID` configuradas, y queda en el registro con quién, qué campaña y qué hizo.
- **CA-12** Dado que faltan `META_PAGE_ID` o permisos del token sobre la página, cuando se abre el constructor, entonces se ve qué falta (igual que en `/admin/estado`) y no se puede publicar; los borradores sí se pueden guardar.
- **CA-13** Dado un entorno que no es producción, cuando se pulsa «Publicar», entonces no se llama a Meta salvo que `META_ADS_SANDBOX=1` (pregunta abierta P5); por defecto se muestra la estructura que se enviaría.
- **CA-14** Dadas las campañas que ya existían o que se crean en el Administrador de anuncios, cuando se abre `/admin/campanas`, entonces se siguen viendo y operando igual que hoy; las creadas desde la tienda llevan la marca «Desde la tienda».
- **CA-15** Dado que `tsc`, `lint` y `test` corren, entonces pasan, con pruebas unitarias de la revisión (`campaign-draft` puro), del armado del cuerpo que se envía a Meta (con los parámetros de URL y `PAUSED`) y de la reanudación de la publicación.

## Datos, permisos y privacidad
- **Nuevo:** ítems `tipo: "campana"` en la tabla de pedidos (ADR 0002, una tabla): borrador, versión, estado, autor, ids de Meta, errores. Sin datos de clientes.
  Se conservan mientras exista la campaña; los descartados expiran a los 90 días (TTL `expira`). Pregunta abierta P6.
- **Quién los ve:** solo el rol admin.
- **A Meta** van solo datos del catálogo (fotos, nombres, precios, URL) y la segmentación por ubicación y edad. Ningún dato personal; no se crean públicos personalizados con listas de clientes.
- **Permisos del token:** además de los actuales, el usuario del sistema necesita la **página** asignada (crear anuncios en su nombre) y, si se usa Instagram, la cuenta de Instagram. Es un cambio en el Business Manager, no en el código.

## Riesgos
| Riesgo | Mitigación |
|---|---|
| Se gasta dinero sin querer | Todo se publica en `PAUSED`; activar pide confirmación y repite la revisión; tope `META_MAX_DAILY_BUDGET` |
| Publicación a medias deja objetos sueltos en Meta | Ids guardados paso a paso, reanudación idempotente, todo en pausa; descartar ofrece archivar lo creado |
| Meta cambia la API (objetivos ODAX, Advantage+) | Versión fija en `META_API_VERSION`; cuerpos armados en una función pura con pruebas; revisión en `/admin/estado` |
| Anuncios rechazados por políticas (por ejemplo, comparar con marcas: «inspirado en…») | Se muestra el motivo de Meta; guía de textos en el README; P7 |
| Escritura en la cuenta real durante el desarrollo | CA-13: sin llamadas a Meta fuera de producción salvo permiso explícito; cualquier prueba real con el dueño y en pausa |
| Optimizar por «Compra» con pocas compras confirmadas: el aprendizaje no termina | P1: elegir el evento por volumen; el panel muestra cuántos eventos tuvo la semana anterior |

## Preguntas abiertas
- [ ] **P1** Evento de optimización por defecto: ¿«Inicio de compra» (pedido enviado, más volumen) hasta llegar a ~50 compras confirmadas por semana, y después «Compra»? ¿O siempre «Compra»?
- [ ] **P2** ¿Qué valor tendrá `META_MAX_DAILY_BUDGET` (hoy el código usa 300.000 COP si falta) y qué presupuesto mensual total?
- [ ] **P3** Público: ¿todo Colombia o solo los departamentos y ciudades a los que envían? ¿Hay rango de edad o género que se quiera excluir?
- [ ] **P4** ¿Se anuncia también en Instagram? (Si sí, se necesita el id de la cuenta de Instagram conectada a la página.)
- [ ] **P5** ¿Autorizas, para la verificación, publicar **una** campaña real en pausa desde la tienda (sin activarla) y archivarla después?
- [ ] **P6** ¿Cuánto tiempo se guardan los borradores descartados? (Propuesta: 90 días.)
- [ ] **P7** ¿Hay frases o comparaciones con marcas que no se deban usar en los anuncios (política de la tienda o de Meta)?
- [ ] **P8** Tu margen bruto promedio, para mostrar en el borrador el ROAS de equilibrio (1 ÷ margen) junto al presupuesto.

## Decisiones tomadas
- (2026-12-11) Mientras se responden P1–P8 se usan valores por defecto configurables (ver `plan.md` → Enfoque). P3 se reduce a todo Colombia en esta versión.
- (2026-12-11) Un solo anuncio por borrador (imagen o carrusel); las variantes A/B quedan para después.
- (2026-12-11) Sin Instagram configurado, la revisión advierte que el anuncio no sale en Instagram ni Threads (alerta vista por el dueño en el Administrador de anuncios).
- (2026-12-11) Publicar siempre en pausa y activar en un paso aparte: nada gasta sin una segunda confirmación. Alternativa descartada: publicar activo.
- (2026-12-11) Sin videos en la primera versión: la carga por partes y el procesamiento de Meta duplican el tamaño del cambio.

## Verificación
| CA | Resultado | Evidencia |
|---|---|---|
| CA-1 | ✓ revisión | Cada acción de `borradores/actions.ts` empieza con `requireAdmin`; las páginas muestran «Solo un administrador…» al operador |
| CA-2 | ⏳ | Código listo (`createDraft`, lista en `/admin/campanas`). Probarlo crea un ítem en la tabla real: con el dueño |
| CA-3 | ✓ | `normalizeDraft` solo acepta campos de `DraftData`; precio, nombre y foto salen de `serverCatalog()` (pruebas CA-3) |
| CA-4 | ✓ | `budgetProblem` en guardar y en la revisión (pruebas CA-4) |
| CA-5 | ✓ revisión | `saveDraft`: `#v = :v AND estado IN (borrador, incompleta)` → «El borrador cambió mientras tanto» |
| CA-6 | ✓ | `reviewDraft` (pruebas CA-6); botón «Publicar en pausa» deshabilitado con bloqueantes |
| CA-7 | ✓ unitaria / ⏳ en Meta | Cuerpos con `PAUSED` y `url_tags` (pruebas CA-7). Publicación real: P5 |
| CA-8 | ✓ unitaria / ⏳ en Meta | `nextStep` (pruebas CA-8); `saveMetaId` tras cada paso; `finishPublish(false)` → «incompleta» |
| CA-9 | ✓ revisión | `lockForPublish`: condición de versión y estado, con vencimiento de 5 min |
| CA-10 | ✓ revisión / ⏳ en Meta | `activateDraftAction` repite `reviewWithServerData` antes de `activateInMeta` |
| CA-11 | ✓ | Cuerpos usan solo página y píxel configurados (prueba CA-11); `activateInMeta` y `archiveInMeta` comprueban la cuenta |
| CA-12 | ✓ | Revisión bloquea sin `META_PAGE_ID` (prueba CA-12); `/admin/estado` revisa la página con el token |
| CA-13 | ✓ revisión | `adsWriteAllowed()`: fuera de producción `publishDraftAction` devuelve los cuerpos sin llamar a Meta |
| CA-14 | ✓ revisión / ⏳ en local | `CampaignTable` muestra «✎ Desde la tienda» con `draftByCampaign`; el resto de la tabla no cambió |
| CA-15 | ✓ | `tsc` 0 errores, `lint` 0, `pnpm test` 43 pruebas, `pnpm build` correcto (2026-12-11) |

## Resultado (después de entregar)
Pendiente.
