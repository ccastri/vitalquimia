# 0001 · El catálogo en S3 es la única fuente de verdad

- **Estado:** Aceptada
- **Fecha:** 2026-11 (documentada el 2026-12-10)

## Contexto
El catálogo empezó en una Google Sheet. Editarla exigía permisos de Google, no dejaba historial por operador y la tienda
dependía de que la hoja publicada respondiera.

## Decisión
El catálogo es un JSON privado en S3 (`catalogo/catalogo.json`, versionado), editado solo desde `/admin` y por cargas de
Excel con vista previa. Todo lo demás (tienda, Meta, exportaciones) **se deriva** de él. La Sheet y `catalog.json` quedan como respaldo de lectura.

## Alternativas descartadas
- Base de datos relacional: costo y operación de más para ~200 filas.
- Mantener la Sheet como fuente: sin control de acceso por rol ni concurrencia segura.

## Consecuencias
- Escrituras con ETag (`If-Match`): si dos personas guardan a la vez, la segunda revisa de nuevo.
- Cualquier copia (Meta, Excel) es de solo lectura y se regenera; nunca se edita el catálogo en otro lado.
- Datos que cambian muchas veces al día y de forma concurrente (stock) **no** van en este JSON: ver 0007.
