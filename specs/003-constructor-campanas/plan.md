# Plan · 003 Constructor de campañas

## Enfoque
Un borrador es un ítem `campana#<uuid>` en la tabla única (ADR 0002). La lógica que decide va en `src/lib/campaign-draft.ts`
(pura, con pruebas): normaliza y valida el borrador, calcula la revisión contra el catálogo y el stock, y arma los cuerpos
exactos que se envían a la API de Marketing. `src/lib/campaign-drafts.ts` (DynamoDB) guarda con versión y toma el bloqueo
de publicación. `src/lib/meta-publish.ts` ejecuta los pasos de publicación en orden, cada uno solo si su id todavía no está
guardado, y guarda el id apenas Meta lo devuelve: así reintentar continúa donde quedó (CA-8). Todo se crea en `PAUSED`.
Activar repite la revisión y cambia campaña, conjunto y anuncios a `ACTIVE`.

Es lo más simple que cumple los CA: no hay cola ni tareas en segundo plano (la publicación son 4 a 14 llamadas cortas, dentro
del tiempo de una acción del servidor), no hay tabla nueva y la interfaz reutiliza el panel existente.

**Valores por defecto mientras el dueño responde las preguntas abiertas** (se cambian sin tocar el código de publicación):
- P1: el borrador elige el evento; por defecto «Inicio de compra» (`INITIATE_CHECKOUT`).
- P2: tope `META_MAX_DAILY_BUDGET` (el mismo que ya usa el panel; 300.000 COP si falta) y mínimo 5.000 COP.
- P3: segmentación por país (Colombia), edades 18 a 65+, género opcional y público Advantage+. Departamentos y ciudades quedan para una versión siguiente (requieren buscar las llaves geográficas de Meta).
- P4: Instagram solo si existe `META_INSTAGRAM_ID`.
- P5: CA-13, nunca se llama a Meta fuera de producción salvo con `META_ADS_SANDBOX=1`.
- P6: descartados expiran a los 90 días.
- P8: ROAS de equilibrio solo si existe `META_MARGEN_BRUTO` (no se inventa el margen).

## Cambios por área
| Área | Archivo | Cambio |
|---|---|---|
| Lógica pura | `src/lib/campaign-draft.ts` | Tipos, `normalizeDraft`, `reviewDraft`, `buildMetaPayloads`, `nextStep`, límites de texto |
| Pruebas | `src/lib/campaign-draft.test.ts` | CA-3, CA-4, CA-6, CA-7 (cuerpos con `PAUSED` y `url_tags`), CA-8 (reanudación) |
| Datos | `src/lib/campaign-drafts.ts` | Crear, leer, listar, guardar con versión, bloqueo de publicación, guardar ids paso a paso, descartar |
| Meta | `src/lib/meta-publish.ts` | Subir imágenes (`adimages`), conjunto de productos, campaña, conjunto, creativo, anuncios; activar; archivar |
| Meta | `src/lib/meta.ts` | `pageId()`, `instagramId()`, `adsWriteAllowed()` |
| Meta | `src/lib/meta-catalog.ts` | Exportar `metaJpgFor` (foto JPG que ya usa el catálogo) |
| Panel | `src/app/admin/campanas/borradores/actions.ts` | `createDraft`, `saveDraft`, `duplicateDraft`, `discardDraft`, `publishDraft`, `activateDraft` con `requireAdmin` |
| Panel | `src/app/admin/campanas/nueva/page.tsx` | Crea el borrador y redirige al editor |
| Panel | `src/app/admin/campanas/borradores/[id]/page.tsx` + `DraftEditor.tsx` | Editor, vista previa, revisión, publicar, activar |
| Panel | `src/app/admin/campanas/page.tsx`, `CampaignTable.tsx` | Lista de borradores, botón «Nueva campaña», marca «Desde la tienda» (CA-14) |
| Estado | `src/app/admin/estado/page.tsx` | Revisa página e Instagram (CA-12) |
| Docs | `README.md`, `.env.example`, `metricas.md`, `glosario.md`, ADR 0008 | Operación y variables |

## Modelo de datos
Ítem `id = campana#<uuid>`, `tipo = "campana"`, `creado` (índice `por_fecha`), `actualizado`, `autor`, `actualizadoPor`,
`version` (número), `estado` ∈ `borrador | publicando | incompleta | publicada | descartada`, `datos` (el borrador normalizado),
`meta` (mapa de ids: `campaignId`, `adsetId`, `productSetId`, `creativeId`, `imagenes{sku→hash}`, `anuncios{clave→adId}`),
`error`, `bloqueoHasta` (ISO), `expira` (TTL, solo descartados).

- **Guardar:** `UpdateItem` con `ConditionExpression: version = :v AND estado IN (borrador, incompleta)` → `version + 1` (CA-5).
- **Publicar:** `UpdateItem` `estado = publicando, bloqueoHasta = ahora + 2 min` con condición `version = :v AND (estado IN (borrador, incompleta) OR (estado = publicando AND bloqueoHasta < :ahora))` (CA-9).
- **Cada paso:** `SET meta.<campo> = :id` con condición `estado = publicando` (si otro proceso tomó el bloqueo después de vencer, este se detiene).
- **Fin:** `estado = publicada` o `incompleta` + `error`.
- Migración: ninguna (ítems nuevos).

## Interfaces
- `saveDraft(id, version, datos)` → `{ ok, version } | { ok: false, error }`.
- `publishDraft(id, version)` → `{ ok, estado, simulado?, cuerpos? } | { ok: false, error }`. Fuera de producción sin `META_ADS_SANDBOX=1` devuelve los cuerpos que enviaría (CA-13) y no cambia el estado.
- `activateDraft(id)` → repite `reviewDraft`; con bloqueantes devuelve el motivo (CA-10).
- Meta (Graph API `META_API_VERSION`): `POST act_x/adimages` (bytes), `POST <catálogo>/product_sets`, `POST act_x/campaigns`
  (`OUTCOME_SALES`, `special_ad_categories: []`, `daily_budget`, `status: PAUSED`), `POST act_x/adsets` (`OFFSITE_CONVERSIONS`,
  `promoted_object`, `targeting`, `status: PAUSED`), `POST act_x/adcreatives` (`object_story_spec`, `url_tags`),
  `POST act_x/ads` (`status: PAUSED`). Activar: `POST <id> status=ACTIVE` en anuncios, conjunto y campaña.

## Concurrencia y fallos
- Dos admins editando: versión (CA-5). Dos publicando: bloqueo condicional con vencimiento (CA-9).
- Meta falla a la mitad: el error se guarda, el estado queda `incompleta` y los ids creados siguen guardados; reintentar salta lo creado (CA-8).
- Si Meta crea el objeto pero no se alcanza a guardar el id (caída entre las dos llamadas), un reintento puede crear un duplicado **en pausa**; todos los objetos llevan el id corto del borrador en el nombre para encontrarlo. Riesgo aceptado.
- Las comprobaciones de cuenta y página (CA-11) usan solo `META_AD_ACCOUNT_ID` y `META_PAGE_ID`; el navegador nunca manda ids de Meta.

## Pruebas
| Qué | Tipo | CA |
|---|---|---|
| `normalizeDraft` ignora precio, nombre y foto del navegador; recorta textos | unitaria | CA-3 |
| Presupuesto fuera de rango | unitaria | CA-4 |
| Revisión: agotado, oculto, sin foto, fuera del catálogo de Meta, sin control | unitaria | CA-6 |
| Cuerpos: `PAUSED` en todo, `url_tags`, cuenta y página configuradas | unitaria | CA-7, CA-11 |
| `nextStep` salta lo ya creado | unitaria | CA-8 |
| Roles | revisión de `requireAdmin` en cada acción | CA-1 |
| Versión y bloqueo | revisión de condiciones | CA-5, CA-9 |
| Simulación fuera de producción | manual en local | CA-13 |
| Página carga y tabla marca «Desde la tienda» | manual en local | CA-2, CA-14 |
| Publicación real en pausa | con el dueño (P5) | CA-7, CA-8, CA-10 |

## Despliegue y reversa
1. Variables en Vercel: `META_PAGE_ID` (obligatoria para publicar), `META_INSTAGRAM_ID` y `META_MARGEN_BRUTO` (opcionales).
2. El usuario del sistema con la página asignada (permiso de anuncios).
3. Desplegar. Sin infraestructura nueva (la tabla y el índice ya existen).
4. Reversa: volver al despliegue anterior. Los ítems `campana#` quedan en la tabla sin efecto; las campañas creadas siguen en Meta y se operan desde el Administrador de anuncios.
