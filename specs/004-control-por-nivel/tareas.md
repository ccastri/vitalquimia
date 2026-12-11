# 004 · Tareas

Tamaño M: sin plan aparte. Enfoque: conteos y estados de conjuntos y anuncios en la misma llamada de campañas
(expansión de campos); el detalle (nombres, presupuestos, métricas, miniaturas) se pide al abrir la campaña con
2 llamadas; acciones del servidor por nivel que validan la cuenta antes de escribir.

- [x] **T1** Lógica pura en `src/lib/campaign-children.ts`: estructura por campaña, salud («Saliendo» / «No sale»
  y por qué), estado efectivo local tras un cambio y aviso de «deja la campaña sin nada». Período en
  `src/lib/ads-period.ts`. Pruebas en `campaign-children.test.ts`. — CA-4, CA-5 · `pnpm test`
- [x] **T2** `meta-ads.ts`: estados de conjuntos y anuncios en `getCampaigns` (expansión de campos);
  `getCampaignTree` (2 llamadas); lectura de un conjunto o anuncio con su cuenta; quitar `getTopAds`. — CA-1, CA-2, CA-7
- [x] **T3** Acciones en `app/admin/campanas/actions.ts`: `loadCampaignTree`, `changeChildStatus`,
  `changeAdsetBudget`, con `requireAdmin`, validación de cuenta, registro y aviso de límite. — CA-3, CA-6, CA-7, CA-8, CA-9
- [x] **T4** `CampaignBoard.tsx` (reemplaza `CampaignTable.tsx`): tarjeta por campaña, franja de salud,
  interruptores por nivel, presupuesto editable en campaña y conjunto, árbol desplegable con miniaturas, diseño
  para celular. `page.tsx` sin «Anuncios con más inversión». — CA-1, CA-3, CA-4, CA-5, CA-10, CA-11
- [x] **T5** Verificación: `tsc`, `lint`, `test`, `build`; lecturas reales contra Meta (sin escribir) y revisión
  del diff contra los CA.
- [x] **T6** Documentación: README de operación, `metricas.md` (métrica de apoyo), spec con verificación y estado.
- [ ] **T7** Con el dueño: revisar la vista en el celular y pausar/activar un anuncio y cambiar el presupuesto de un conjunto reales (CA-3, CA-6, CA-10).
