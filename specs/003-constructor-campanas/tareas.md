# Tareas · 003 Constructor de campañas

- [x] **T1** Lógica pura `campaign-draft.ts`: tipos, normalización, revisión, cuerpos para Meta, siguiente paso (CA-3, CA-4, CA-6, CA-7, CA-8, CA-11)
  - Verificación: `pnpm test` con `campaign-draft.test.ts`.
- [x] **T2** Variables en `meta.ts` (`pageId`, `instagramId`, `adsWriteAllowed`) y foto JPG exportada desde `meta-catalog.ts` (CA-12, CA-13)
  - Verificación: `tsc`.
- [x] **T3** Datos `campaign-drafts.ts`: crear, leer, listar, guardar con versión, bloqueo, ids paso a paso, descartar (CA-2, CA-5, CA-9)
  - Verificación: `tsc`; revisión de condiciones contra el plan.
- [x] **T4** Publicación `meta-publish.ts`: imágenes, conjunto de productos, campaña, conjunto, creativo, anuncios, activar, archivar (CA-7, CA-8, CA-10, CA-11)
  - Verificación: `tsc`; revisión de `status: PAUSED` y reanudación.
- [x] **T5** Acciones del servidor con `requireAdmin`, simulación fuera de producción y registro de pauta (CA-1, CA-4, CA-10, CA-11, CA-13)
  - Verificación: `tsc`; cada acción empieza con `requireAdmin`.
- [x] **T6** Páginas: `/admin/campanas/nueva`, editor con vista previa y revisión, lista de borradores y marca «Desde la tienda» (CA-2, CA-6, CA-12, CA-14)
  - Verificación: `next build` y carga en local.
- [x] **T7** `/admin/estado`: página e Instagram (CA-12)
- [x] **T8** Documentación: README (Meta → Constructor), `.env.example`, métricas, glosario, índice de ADR
- [x] **T9** Verificación (`tsc`, `lint`, `test`, `build`) y tabla de la spec
- [ ] **T10** Con el dueño: variables en Vercel, despliegue y una publicación real en pausa (P5)
