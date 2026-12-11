# 0005 · El catálogo de Meta se sincroniza por API, sin feed público

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Spec relacionada:** specs/001-integracion-meta

## Contexto
Meta necesita el catálogo para anuncios dinámicos. La primera carga fue un Excel manual. El dueño no quiere publicar un CSV en Vercel.

## Decisión
La tienda envía el catálogo completo a Meta con `items_batch` (crear/actualizar y borrar lo que ya no está) al guardar el
catálogo o cuando el stock agota o repone una presentación, y con el botón «Sincronizar ahora». Las fotos se convierten
a JPG cuadrado y se guardan en `productos/meta/` (CloudFront). El `id` en Meta es el SKU, igual al `content_id` del Píxel.

## Alternativas descartadas
- Feed CSV programado: archivo público con el catálogo completo (rechazado por el dueño).
- Excel manual: se desactualiza y duplica la fuente de verdad.

## Consecuencias
- No se debe volver a subir Excel a Meta: el catálogo de Meta es una copia que la tienda sobrescribe.
- Si la tienda no puede leer el catálogo, no borra nada en Meta (protección contra vaciarlo).
