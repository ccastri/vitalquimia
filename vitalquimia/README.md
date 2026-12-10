# Vitalquimia — Perfume Boutique

Tienda en Next.js. El catálogo (datos y fotos) vive en **Amazon S3** y se administra desde el panel **`/admin`**: lo que un operador guarda aparece en la tienda al instante, sin tocar código.

La Google Sheet sigue funcionando como respaldo: si S3 no está configurado, la tienda la lee como antes (ver más abajo).

## Panel de operadores (`/admin`)

1. Entra a `https://<tu-dominio>/admin` con tu usuario y clave.
2. **Agregar un producto:** botón **+ Nuevo producto** → llena los datos → **Subir foto** → **Guardar**.
3. **Cambiar precio, foto u ocultar:** busca el producto → **Editar**. Para ocultarlo (agotado) desmarca *Visible en la tienda*; no se borra nada.
4. Cada presentación (Caja, Cofre, 30 ml…) es una fila. Para agregar otra presentación de un producto existente, crea un producto nuevo con **el mismo id**.

Las fotos se suben directamente del navegador a S3 (PNG, JPG o WebP, máx. 8 MB). Cada guardado queda registrado con el nombre del operador y la fecha.

## Pedidos (`/admin/pedidos`)

El checkout separa dos intenciones:

| El cliente… | Usa | ¿Se guarda pedido? |
|---|---|---|
| Quiere comprar | **Hacer pedido** (con datos de entrega y forma de pago) | Sí: queda **Por confirmar** con número `VQ-AAMMDD-XXXX` |
| Tiene dudas | **¿Dudas? Pregúntanos por WhatsApp** (bolsa, checkout, ficha del producto) | No: abre WhatsApp con lo que está mirando |

Después de **Hacer pedido** la bolsa se vacía y el cliente ve `/carrito/confirmacion`: número, resumen y "te escribimos por WhatsApp para confirmar". Escribir él primero es opcional. La confirmación se lee de la pestaña del cliente (`sessionStorage`); el número nunca sirve para consultar un pedido en el servidor, así nadie ve datos de otro cliente adivinando un número. Los precios se recalculan en el servidor con el catálogo. Si el pedido no se puede guardar (tabla sin configurar o error), el cliente sigue por WhatsApp con el pedido completo para no perder la venta.

**La tienda confirma.** En `/admin/pedidos`, **Escribir al cliente** abre WhatsApp con un mensaje preparado según el estado (en *Por confirmar*: productos, total y "¿confirmamos tu pedido?"). Estados:

```
Por confirmar → Confirmado → Enviado → Entregado
Por confirmar → Sin respuesta (no contestó; se puede reactivar) | Cancelado
```

Los pedidos *Por confirmar* con más de 24 h se resaltan arriba de la lista. Cada cambio queda en el **historial** del pedido (estado, operador y hora), visible como línea de tiempo en el detalle.

**Pedidos simultáneos:**
- Cada pedido es un ítem independiente escrito con `attribute_not_exists(id)`: muchos clientes a la vez no se bloquean ni se pisan (no hay contador ni stock compartido).
- **Doble envío del mismo cliente** (doble clic, reintento con mala señal): el navegador manda un UUID por intento; el pedido y la marca `intento#<uuid>` se escriben en una sola transacción, y un reenvío devuelve el mismo número. Las marcas se borran solas en 24 h (TTL `expira`).
- **Dos operadores cambian el mismo pedido:** bloqueo optimista; el cambio solo se aplica si el estado sigue siendo el que vio el operador. Si no, se le avisa quién lo cambió y se muestra el estado actual.

Configuración: `terraform apply` en `../infra` (crea la tabla y los permisos) y `PEDIDOS_TABLE=vitalquimia-pedidos` en `.env.local` y en Vercel (Production y Preview); vuelve a desplegar. La tabla guarda nombre, celular y dirección de clientes: no la compartas ni exportes fuera de la cuenta.

## Catálogo en S3: configuración (una sola vez)

La infraestructura (bucket, CloudFront, permisos y CORS) está como Terraform en la carpeta **`infra/`**, al lado de este proyecto. Ver [`../infra/README.md`](../infra/README.md).

1. Crea la infraestructura con Terraform (`../infra/README.md`, pasos 1–4).
2. Copia `.env.example` a `.env.local` y pega el output `env_local` de Terraform. Agrega `ADMIN_OPERADORES` y `ADMIN_SESSION_SECRET`.
3. Inicia sesión con el perfil de mínimos permisos:
   ```bash
   aws sso login --profile vitalquimia
   ```
4. **Migra el Excel y las fotos** (una sola vez):
   ```bash
   pnpm migrar -- --excel "../Vitalquimia — Catálogo tienda.xlsx" --fotos ~/Downloads/inventario_perfumes
   ```
   - Sube a S3 las fotos de `public/products` que usa el Excel y escribe el catálogo en `catalogo/catalogo.json`.
   - `--fotos` (opcional): la carpeta `inventario_perfumes` de Drive descargada. Una foto se asigna al producto cuyo nombre coincide con el del archivo (`9AM Dive.png` → *9AM Dive*) y solo se usa en productos sin foto; con `--reemplazar-fotos` reemplaza también las existentes.
   - `--prueba` muestra el resultado sin subir nada. Si el catálogo ya existe en S3 el script se detiene; `--forzar` lo sobrescribe (se pierden los cambios hechos en `/admin`).

También funciona con servicios compatibles con S3 (Cloudflare R2, MinIO): define `AWS_ENDPOINT_URL_S3` y, si hace falta, `S3_FORCE_PATH_STYLE=true`.

## Mejorar fotos (ampliar con IA y quitar el fondo)

Las fotos originales son pequeñas (la mayoría de 300–600 px). `scripts/fotos/mejorar_fotos.py` las amplía 4× con **Real-ESRGAN**, quita el fondo con **BiRefNet** (rembg) y las deja recortadas y centradas en un lienzo transparente de 1200×1200. Todo corre en tu Mac, gratis; las fotos no salen de tu equipo.

```bash
pnpm fotos:instalar                                  # una sola vez (~1,5 GB con los modelos)
aws sso login --profile vitalquimia
pnpm fotos:mejorar -- --s3                           # procesa todo el catálogo (~20 min) en fotos-mejoradas/
open fotos-mejoradas/comparacion.html                # revisa: original · sin fondo · como en la tienda
pnpm fotos:mejorar -- --s3 --mantener-fondo kit-collection-lattafa   # repite las que deben conservar la caja
pnpm fotos:mejorar -- --s3 --subir                   # sube a S3 y actualiza el catálogo
```

- Arriba en `comparacion.html` aparecen las que conviene revisar: originales de menos de 300 px (la IA no puede recuperar el texto de la etiqueta; mejor conseguir la foto oficial de la marca), kits y recortes dudosos.
- `--solo id1,id2` procesa solo esos productos; `--limite N` las primeras N.
- Las fotos mejoradas se suben como `productos/<id>/hd-….webp` y las originales no se borran. Si algo sale mal, el catálogo anterior se recupera desde las versiones del bucket.
- Volver a ejecutar `--s3` salta las fotos que ya están mejoradas; las nuevas que suban los operadores se pueden mejorar igual.

## Credenciales de AWS sin llaves

La app y los scripts usan la cadena estándar de credenciales de AWS, así que no hace falta guardar `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` en ningún archivo.

**En tu computador (migración y `pnpm dev`): IAM Identity Center (SSO)**

1. Activa **IAM Identity Center** y crea tu usuario (ver `../infra/README.md`). Terraform crea el permission set `VitalquimiaCatalogo` con los permisos mínimos y te lo asigna.
2. Instala la AWS CLI (`brew install awscli`) y ejecuta:
   ```bash
   aws configure sso --profile vitalquimia
   ```
3. Cada día que trabajes (las credenciales duran unas horas y se renuevan con el navegador):
   ```bash
   aws sso login --profile vitalquimia
   ```
4. Con `AWS_PROFILE=vitalquimia` en `.env.local`, `pnpm migrar` y `pnpm dev` usan esas credenciales temporales. Verifica con `aws sts get-caller-identity --profile vitalquimia`.

**En producción: rol IAM con OIDC**

El hosting se identifica ante AWS con un token firmado y recibe credenciales temporales de un rol IAM (con la misma política). No hay llaves que puedan filtrarse.
- **Vercel** (ya conectado en `src/lib/s3.ts`: si existe `AWS_ROLE_ARN`, la app usa ese rol vía OIDC):
  1. En `../infra/terraform.tfvars` define `vercel_team_slug` (el slug de tu equipo en Vercel, el de la URL `vercel.com/<slug>`) y `vercel_project_name` (el nombre exacto del proyecto). Ejecuta `terraform apply`: crea el proveedor OIDC y el rol `vitalquimia-vercel`, que solo pueden usar los entornos *production* y *preview* de ese proyecto.
  2. En Vercel → proyecto → **Settings → Security → Secure backend access with OIDC federation**: actívalo con **Issuer Mode: Team**.
  3. Agrega la variable `AWS_ROLE_ARN` con el valor de `terraform output vercel_role_arn` (en Production y Preview), además de `AWS_REGION`, `S3_BUCKET`, `S3_PUBLIC_URL`, `PEDIDOS_TABLE`, `ADMIN_OPERADORES` y `ADMIN_SESSION_SECRET`. **No** pongas `AWS_PROFILE` ni llaves de acceso.
  4. Vuelve a desplegar. Si el rol no está bien configurado, la tienda sigue funcionando con el catálogo de respaldo y `/admin` muestra el error al guardar.
- **AWS (Amplify, ECS, EC2, Lambda):** asigna el rol al servicio; el SDK lo toma solo, sin variables.
- Solo si tu hosting no soporta nada de esto, usa llaves de acceso de un usuario IAM con la política mínima y rótalas cada 90 días.

## Ver las variables de entorno

Úsalo para revisar la configuración, por ejemplo cuando `/admin` dice "no está configurado" o el login falla. Las claves (`ADMIN_OPERADORES`, `ADMIN_SESSION_SECRET`) **no se imprimen completas**: se muestra solo si existen y cuántos caracteres tienen, porque lo que se imprime en la terminal queda en el historial y en capturas de pantalla.

**Local (`.env.local`), sin mostrar valores secretos:**

```bash
awk -F= '/^[A-Z0-9_]+=/ { k = $1; v = substr($0, index($0, "=") + 1); gsub(/^"|"$/, "", v)
  if (v == "") v = "(vacía)"
  else if (k ~ /SECRET|OPERADORES|PASSWORD|KEY|TOKEN/) v = "*** (" length(v) " caracteres)"
  print k " = " v }' .env.local
```

Ejemplo de salida:

```
AWS_REGION = us-east-2
AWS_PROFILE = vitalquimia
S3_BUCKET = vitalquimia-catalogo-…
PEDIDOS_TABLE = vitalquimia-pedidos
ADMIN_OPERADORES = *** (32 caracteres)
ADMIN_SESSION_SECRET = *** (64 caracteres)
```

`ADMIN_SESSION_SECRET` necesita 32 caracteres o más. `ADMIN_OPERADORES` tiene el formato `usuario:clave`, con varios separados por comas.

**Una sola variable** (solo las que no son secretas):

```bash
grep '^PEDIDOS_TABLE=' .env.local
```

**Valores que genera Terraform** (región, bucket, URL de las fotos, tabla de pedidos). No contienen secretos:

```bash
cd ../infra
AWS_PROFILE=vitalquimia-admin ./tf.sh output -raw env_local   # bloque listo para .env.local
AWS_PROFILE=vitalquimia-admin ./tf.sh output vercel_role_arn  # valor de AWS_ROLE_ARN en Vercel
AWS_PROFILE=vitalquimia-admin ./tf.sh output orders_table     # valor de PEDIDOS_TABLE
```

**Vercel** (necesitas la CLI: `pnpm add -g vercel`, luego `vercel login` y `vercel link` en esta carpeta):

```bash
vercel env ls                 # nombres y entornos de cada variable (Production / Preview / Development), sin valores
vercel env ls production      # solo las de producción
```

Si a una variable le falta un entorno, por ejemplo `PEDIDOS_TABLE` solo en Production, las URLs de Preview no la tienen. Después de agregar o cambiar una variable hay que **volver a desplegar**.

Para ver los valores de Vercel: `vercel env pull .env.vercel --environment=production` los descarga a un archivo (ignorado por git; bórralo al terminar). Las variables marcadas como *Sensitive* llegan vacías: Vercel no las devuelve nunca, ni siquiera a ti.

**AWS: confirmar con qué cuenta y rol estás conectado:**

```bash
aws sts get-caller-identity --profile vitalquimia        # perfil de la app (pnpm dev, migrar)
aws sts get-caller-identity --profile vitalquimia-admin  # perfil de Terraform
```

Si responde *Token is expired*, ejecuta `aws sso login --profile <perfil>`.

## Respaldo: Google Sheet

Solo se usa si S3 no está configurado. Abre la hoja **Vitalquimia — Catálogo tienda** en Google Drive. Cada fila es una presentación de un producto.

| Columna | Qué poner |
|---|---|
| `id` | Identificador único del producto, en minúsculas y con guiones: `khamrah`, `yara-candy`. Las filas con el mismo `id` son presentaciones del mismo producto (por ejemplo Caja y Cofre). Si lo dejas vacío se genera a partir del nombre. **No cambies el `id` de un producto que ya existe**: es su dirección en la tienda. |
| `nombre` | Nombre como se muestra: `Khamrah`. |
| `casa` | Marca: `Lattafa`, `Armaf`… Si no la sabes: `Línea árabe`. |
| `para` | `Dama`, `Hombre` o `Unisex`. |
| `tipo` | `Perfume` o `Kit`. |
| `presentacion` | `Caja`, `Cofre`, `Bolso` o vacío. |
| `ml` | Solo el número: `100`. |
| `costo` | Lo que te cuesta (opcional, la tienda no lo usa). |
| `precio` | **Precio de venta** en pesos. Puede ir como `85000` o `$85.000`. |
| `foto` | Link de la foto (ver abajo). Vacío = se muestra un frasco ilustrado. |
| `nuevo` | `SI` para que salga en "Nuevos lanzamientos". |
| `activo` | `SI` para mostrarlo, `NO` para ocultarlo (por ejemplo si se agota). No borres filas: ponlas en `NO`. |

**Agregar un producto:** añade una fila al final con todas las columnas.
**Cambiar un precio:** edita la columna `precio`.
**Agotado:** pon `activo` en `NO`.

### Fotos

1. Sube la foto a la carpeta de fotos en Google Drive (cuadrada, unos 1200 px, fondo claro).
2. Clic derecho en la foto → **Compartir** → Acceso general: **Cualquier persona con el enlace**.
3. **Copiar enlace** y pégalo en la columna `foto`.

También funcionan los links que empiezan por `/products/...` (fotos incluidas en el proyecto).

### Configuración de la hoja

1. En la hoja: **Archivo → Compartir → Publicar en la web**. Elige solo la pestaña del catálogo y el formato **Valores separados por comas (.csv)**. Copia el link.
   - Lo publicado es visible para cualquiera con el link. Si no quieres que se vea el `costo`, muévelo a otra pestaña o bórralo antes de publicar.
2. Pon el link en la variable `CATALOG_SHEET_CSV_URL` (en `.env.local` para desarrollo y en las variables de entorno del hosting). Ver `.env.example`.
3. Sin esa variable, o si la hoja no responde, la tienda usa la copia incluida en `src/lib/catalog.json`.

La tienda vuelve a leer la hoja como máximo cada 5 minutos (`src/lib/catalog.ts`). Orden de fuentes: S3 → Google Sheet → `catalog.json`.

## Marketing (sin tocar componentes)

Todo lo de campaña está en `src/lib/marketing.ts`:

- **Enlaces para pauta**: los filtros viven en la URL y se pueden combinar con UTM. Ejemplos: `/tienda?g=Dama`, `/tienda?c=Kit`, `/tienda?p=hasta-60`, `/tienda?pr=Cofre`, `/tienda?q=khamrah`, `/tienda?g=Dama&utm_source=ig&utm_campaign=dia-madre`.
- **Banners de campaña**: `?promo=<clave>` muestra el banner definido en `campaigns`.
- **Textos**: barra superior (`announcements`), beneficios (`trustPoints`), titular, texto y color de cada colección (`collections`), productos destacados con insignia "Favorito" (`featured`).
- **Medición**: con `NEXT_PUBLIC_GTM_ID` (Google Tag Manager / GA4) y `NEXT_PUBLIC_META_PIXEL_ID` (Píxel de Meta) la tienda envía `view_item_list`, `select_item`, `view_item`, `add_to_cart`, `begin_checkout`, `search`, `share` y `generate_lead` (clics a WhatsApp). Ver `src/lib/analytics.ts`.

Cada producto tiene un tono de color estable (`src/lib/tones.ts`): pastel en la grilla y vivo en el carrusel y en la cabecera de su ficha. Al tocar una tarjeta, su bloque de color se transforma en la cabecera de la ficha (`<ViewTransition>` de React).

## Desarrollo

```bash
pnpm install
pnpm dev
```

Ajustes generales (moneda, WhatsApp, envío gratis): `src/lib/site.ts`.
