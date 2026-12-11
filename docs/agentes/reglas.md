# Reglas no negociables (con su porqué)

| # | Regla | Por qué | Cómo se cumple |
|---|---|---|---|
| 1 | **Secretos fuera del chat y del código.** No se imprimen, copian ni pegan valores de `.env.local`, Vercel o tokens (Meta, AWS, Telegram, sesión) | Un secreto en un chat o en git se considera filtrado | Para verificar, comprobar que la variable existe (`grep -o '^NOMBRE='`), nunca su valor |
| 2 | **Archivos del negocio fuera de git**: `.env*`, Excel, PDF, CSV, imágenes, `marca/`, `precios/`, `inventario*/` | Tienen costos, márgenes, proveedores y datos de clientes | `.gitignore` en la raíz, en `vitalquimia/` e `infra/`. Antes de un commit: `git status` y `git check-ignore` |
| 3 | **Producción con permiso**: nada de escribir en DynamoDB, S3 o Meta reales, crear pedidos de prueba, desplegar, `terraform apply` ni cambiar presupuestos sin aprobación explícita | Son acciones con costo, visibles para clientes o difíciles de revertir | Probar con datos locales; para Meta usar `META_TEST_EVENT_CODE`; pedir la aprobación nombrando la acción y su destino |
| 4 | **Commit y push solo cuando el dueño lo pide** | El dueño decide qué entra y cuándo | Trabajar en el árbol local y reportar el estado |
| 5 | **Datos personales (Ley 1581)**: ningún dato real de clientes en código, pruebas, specs, logs ni documentación. Lo que va a Meta, cifrado | Obligación legal y confianza del cliente | Pruebas con datos inventados («Cliente Prueba», `3000000000`); hashing en `src/lib/meta.ts` |
| 6 | **El servidor decide precios, stock y totales** | El navegador se puede manipular | `buildOrderData` recalcula todo con el catálogo y el stock |
| 7 | **Concurrencia explícita** en todo lo que dos personas pueden cambiar | Varios operadores trabajan a la vez | ETag en S3; `ConditionExpression` y `TransactWrite` en DynamoDB; mensajes claros si hay conflicto |
| 8 | **Un fallo de un tercero no rompe la venta** (Meta, Telegram) | La venta vale más que la medición | Llamadas a terceros en `after()` y con `try/catch` que solo registra |
| 9 | **Accesibilidad**: estados con icono y palabra; botones y campos con nombre accesible | Usuarios mayores y lectores de pantalla | Revisar cada estado nuevo |
| 10 | **No inventar datos del negocio** (metas, NIT, políticas, precios) | Un número inventado se vuelve una decisión falsa | Pregunta abierta en la spec o «por definir» |
| 11 | **Next.js 16**: leer la guía instalada antes de usar una API | Cambió respecto a lo que los modelos aprendieron | `vitalquimia/node_modules/next/dist/docs/` |
