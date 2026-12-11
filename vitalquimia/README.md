# Vitalquimia — Perfume Boutique

Tienda en Next.js. El catálogo (datos y fotos) vive en **Amazon S3** y se administra desde el panel **`/admin`**: lo que un operador guarda aparece en la tienda al instante, sin tocar código.

La Google Sheet sigue funcionando como respaldo: si S3 no está configurado, la tienda la lee como antes (ver más abajo).

## Panel de operadores (`/admin`)

Pestañas: **Pedidos** (al entrar), **Inventario**, **Resumen**, **Campañas** (solo admin), **Catálogo** y **Estado**.

### Catálogo (`/admin`)

1. Entra a `https://<tu-dominio>/admin` con tu usuario y clave.
2. **Agregar un producto:** botón **+ Nuevo producto** → llena los datos → **Subir foto** → **Guardar**.
3. **Cambiar precio o foto:** busca el producto → **Editar**.
   - **Agotado:** el producto se sigue viendo en la tienda con la etiqueta «Agotado», pero no se puede añadir a la bolsa ni pedir.
   - **Visible en la tienda** desmarcado: el producto desaparece de la tienda.
   - No se borra nada.
4. Cada presentación (Caja, Cofre, 30 ml…) es una fila. Para agregar otra presentación de un producto existente, crea un producto nuevo con **el mismo id**.

Las fotos se reducen en el navegador a 1600 px en WebP antes de subirse, así una foto de 6 MB del celular queda en unos cientos de KB. Cada guardado queda en el **Historial de cambios**, al pie de la página: quién cambió qué precio, foto o estado, y cuándo. Ese historial se guarda 2 años.

**⬆ Cargar Excel** tiene dos opciones:

- **Lista de precios.** Usa el formato de «Vitalquimia SAS.xlsx»: una columna `Perfume` y otra `precio`. También sirve una lista con «Precio Venta Sugerido (PVP)».
  - El panel cruza los nombres con el catálogo, sin importar cómo estén escritos. Por ejemplo, «9 PM (Afnan)» = «9PM», y «Haya Cofre (Lattafa)» = Haya en presentación Cofre.
  - Lo que encuentra queda como **precio sugerido**. La tienda no cambia todavía.
  - En la sección **Precios sugeridos** se ven el precio actual y el sugerido, cuánto cambia, el margen sobre el costo y cómo aparece el producto en la lista, para revisar el cruce. Se marca «⚠ bajo el costo» si el sugerido es menor que el costo.
  - Cada precio se **aprueba** o se **descarta**, uno por uno o varios seleccionados. Al aprobar, cambia en la tienda de inmediato y queda en el historial.
  - Una lista nueva reemplaza las sugerencias que estén pendientes.
  - Los productos de la lista que no están en el catálogo se ignoran. Las presentaciones del catálogo que no aparecen en la lista se muestran al cargarla y su precio queda igual.
- **Catálogo completo.** Es el flujo de abajo.

**Cambios en masa con Excel (catálogo completo):**
1. **⬇ Descargar Excel**: baja el catálogo actual. Trae listas desplegables y una hoja de instrucciones.
2. Cámbialo en Excel: precios, `activo`, `agotado`, `nuevo`, nombres. Para agregar filas nuevas, escríbelas al final.
3. **⬆ Cargar Excel**: muestra una vista previa con las filas nuevas, las que cambian (antes → después) y las que tienen errores, con su número de fila. No se guarda nada hasta **Aplicar**.

Reglas de la carga:
- **No se borra nada.** Las filas que quites del archivo quedan en el catálogo como estaban.
- Cada fila se identifica por id + presentación + ml.
- Si hay un error en cualquier fila, no se aplica nada.
- Si otra persona guarda un cambio mientras revisas la vista previa, se te pide revisar de nuevo.
- Se aceptan variantes de escritura como «Sí», «si» o «x», y «dama» se lee como «Dama».

**Roles:**
- **admin:** puede hacer todo.
- **operador:** gestiona pedidos y ve el catálogo, pero no lo cambia; tampoco exporta pedidos ni borra datos de clientes.

### Acceso y claves

`ADMIN_OPERADORES` lleva una entrada por persona, separadas por comas, con el formato `usuario:clave:rol`. La clave va **cifrada**:

```bash
pnpm clave     # pide usuario, rol y clave (no se ve al escribir) e imprime la entrada lista para pegar
```

- Una clave en texto plano todavía funciona, pero `/admin/estado` la marca para que la cambies.
- **Cambiar la clave de alguien cierra sus sesiones abiertas.** Cambiar `ADMIN_SESSION_SECRET` cierra las de todos.
- Después de 5 intentos fallidos el usuario queda bloqueado 15 min; una misma IP queda bloqueada después de 20. El conteo se guarda en DynamoDB, así que vale para todas las instancias.
- Las sesiones duran 12 h.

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

La vista **Tablero** (por defecto) muestra una columna por estado: en computador se arrastra la tarjeta a otra columna; en celular o con teclado se usa «Mover a…» en la tarjeta. El cambio se ve al instante y se revierte si falla o si otro operador lo cambió antes. *Por confirmar* muestra el más antiguo arriba. Las columnas cerradas (Entregado, Sin respuesta, Cancelado) muestran 20 y luego «Mostrar más». Cancelar pide confirmación. La vista **Lista** conserva el filtro por estado.

Los pedidos *Por confirmar* con más de 24 h se resaltan arriba de la lista. Cada cambio queda en el **historial** del pedido (estado, operador y hora), visible como línea de tiempo en el detalle.

**Para que no se pierda ningún pedido:**
- **Se actualiza solo:** cada 45 s con la pestaña visible y al volver a ella. Los pedidos que llegan con el panel abierto se marcan con **🔔 Recién llegado** hasta abrirlos, y la pestaña del navegador muestra cuántos van, p. ej. «(2) …».
- **+ Nuevo pedido:** sirve para registrar pedidos que llegaron por WhatsApp, por llamada o por redes. Usa los precios del catálogo, recibe un número `VQ-…` y queda en *Por confirmar* como «registrado a mano», con el operador en el historial.
- **Avisos por Telegram** (ver abajo): cada pedido de la tienda llega al celular apenas se guarda.
- **`/admin/estado`:** revisa en vivo el acceso, AWS, el catálogo en S3, la tienda, la tabla de pedidos, los avisos y la conservación de datos. Muestra los valores tal cual, entre comillas, para detectar errores como una letra de más o de menos. Si algo falla, revisa esta página primero.

**En el detalle de cada pedido:**
- **Marcar como enviado** pide la transportadora y el número de guía. Esos datos van en el mensaje de WhatsApp al cliente y en la hoja de empaque.
- **✎ Editar pedido** cambia productos, cantidades, entrega o pago mientras el pedido esté en *Por confirmar*, *Confirmado* o *Sin respuesta*. Usa los precios actuales del catálogo, y el seguimiento queda con el resumen del cambio, por ejemplo «Khamrah: 1 → 2 · Dirección: … → …». Si otro operador lo cambió mientras tanto, no se guarda y se avisa.
- **Nota interna:** solo la ve el equipo, por ejemplo «llamar después de las 5». Queda en el seguimiento con el autor y la hora.
- **🖨 Hoja de empaque:** una hoja con la dirección grande, el cobro contra entrega, la lista de productos con casillas para marcar y las firmas. Al imprimir sale solo la hoja.

En el celular el panel abre en **Lista**. Se cargan los 300 pedidos más recientes, y el botón **Cargar pedidos anteriores** trae los demás.

### Resumen (`/admin/resumen`)

Muestra los últimos 7, 30 o 90 días comparados con el período anterior:
- ventas confirmadas;
- pedidos vendidos;
- ticket promedio;
- tiempo en confirmar (la mediana);
- ventas por día;
- qué pasa con los pedidos: % que termina en venta, sin respuesta y cancelados;
- tienda web frente a pedidos registrados a mano;
- productos más vendidos.

Cuenta como **venta** un pedido confirmado, enviado o entregado. **⬇ Exportar pedidos (Excel)**, solo para el rol admin, baja los pedidos del período para la contabilidad. Ese archivo tiene datos personales: no lo compartas fuera del equipo.

### Datos personales (Ley 1581)

- **Conservación:** una tarea diaria de Vercel Schedules (`vercel.json` → `retencion-datos`, 3 a. m. de Bogotá) quita el nombre, el celular, la dirección y las notas de los pedidos entregados, cancelados o sin respuesta que tengan más de `RETENCION_DIAS`, 730 por defecto. Se conservan número, fechas, productos, totales, ciudad y departamento. Necesita `CRON_SECRET`, una cadena aleatoria de 16 o más caracteres, en Vercel (Production).
- **Si un cliente pide borrar sus datos:** detalle del pedido → **Privacidad del cliente** → escribe BORRAR. Se borran sus datos de **todos** los pedidos con ese celular. No se puede deshacer.

### Avisos de pedidos nuevos (Telegram)

1. En Telegram, habla con **@BotFather** → `/newbot` → copia el token.
2. Crea un grupo con los operadores, agrega el bot y escribe cualquier mensaje en el grupo.
3. Abre `https://api.telegram.org/bot<TOKEN>/getUpdates` y copia `chat.id` (en grupos es negativo, p. ej. `-1001234567890`).
4. Define `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `SITE_URL=https://<tu-dominio>` en `.env.local` y en Vercel; vuelve a desplegar.
5. En `/admin/estado` → **Enviar aviso de prueba**.

El aviso lleva el número, el nombre, la ciudad, los productos y el total, con un botón al panel. No lleva el celular ni la dirección: esos se ven en el panel, con sesión. Si Telegram falla, el pedido se guarda igual y el error queda en el log.

**Pedidos simultáneos:**
- Cada pedido es un ítem independiente escrito con `attribute_not_exists(id)`: muchos clientes a la vez no se bloquean ni se pisan (no hay contador ni stock compartido).
- **Doble envío del mismo cliente** (doble clic, reintento con mala señal): el navegador manda un UUID por intento; el pedido y la marca `intento#<uuid>` se escriben en una sola transacción, y un reenvío devuelve el mismo número. Las marcas se borran solas en 24 h (TTL `expira`).
- **Dos operadores cambian el mismo pedido:** bloqueo optimista; el cambio solo se aplica si el estado sigue siendo el que vio el operador. Si no, se le avisa quién lo cambió y se muestra el estado actual.

Configuración: `terraform apply` en `../infra` (crea la tabla y los permisos) y `PEDIDOS_TABLE=vitalquimia-pedidos` en `.env.local` y en Vercel (Production y Preview); vuelve a desplegar. La tabla guarda nombre, celular y dirección de clientes: no la compartas ni exportes fuera de la cuenta.

## Inventario (`/admin/inventario`)

Unidades por presentación, para la operación del día a día. Spec: [`../specs/002-stock-por-unidades`](../specs/002-stock-por-unidades/spec.md).

- **Cuándo cambian las unidades:**
  - Bajan al **confirmar** un pedido, no al crearlo: un pedido *Por confirmar* todavía no es venta.
  - Si un pedido confirmado pasa a *Cancelado* o *Sin respuesta*, sus unidades vuelven.
  - Editar un pedido confirmado ajusta la diferencia.
- **Si no alcanzan:** el pedido no se confirma y el panel dice cuántas quedan. Edita el pedido o registra la entrada de mercancía.
- **Agotado automático:** con 0 unidades, la presentación aparece «Agotado» en la tienda, no se puede pedir y Meta la marca sin existencias. Al reponer, vuelve sola.
- **Sin control:** una presentación sin unidades registradas se vende sin límite, como antes. El control empieza con el primer conteo o con «Empezar control».

| Acción | Quién | Qué hace |
|---|---|---|
| **+ Entrada** | Operador o admin | Suma lo que llegó (con nota, p. ej. el proveedor) |
| **Ajustar** / **Empezar control** | Admin | Fija el número real (después de contar, una rotura, un regalo…) |
| **Dejar sin control** | Admin | Vuelve a vender sin límite |
| **Conteo con Excel** | Admin | ⬇ Plantilla con todas las presentaciones → escribe lo contado en «Conteo» → ⬆ Cargar → revisa las diferencias → **Aplicar** |

- **Conteo con Excel:**
  - Una fila vacía no cambia nada.
  - Si una venta cambia las unidades de una fila entre la vista previa y «Aplicar», esa fila no se aplica y se avisa.
- **Por confirmar y disponible:** «Por confirmar» son las unidades en pedidos pendientes, y «Disponible» = unidades − por confirmar. En ⚠ rojo significa que no alcanza para todos los pendientes.
- **Movimientos:** cada cambio queda registrado con fecha, presentación, motivo (venta, devolución, edición, entrada, ajuste o conteo), cambio, saldo y quién lo hizo. Se guarda 2 años.
- **Avisos por Telegram:** llegan cuando una venta deja una presentación en stock bajo (`STOCK_BAJO`, 3 por defecto) o agotada.
- **Ventas fuera de la tienda** (local, WhatsApp): regístralas como pedido con **+ Nuevo pedido** y confírmalo, o haz un ajuste.
- **Cambiar el id o la presentación de un producto** cambia su SKU. Las unidades viejas aparecen en «Stock de presentaciones que ya no están en el catálogo»; trasládalas con un ajuste.

## Meta (Facebook / Instagram)

Spec: [`../specs/001-integracion-meta`](../specs/001-integracion-meta/spec.md). Variables en `.env.example` (sección Meta). **Los tokens nunca se pegan en un chat.**

- **Catálogo:**
  - Al guardar cambios en Catálogo, o cuando una presentación se agota o se repone, la tienda envía el catálogo a Meta por la API. No hay archivo público.
  - En **Campañas → Sincronizar ahora** se ve el resultado.
  - No vuelvas a subir Excel a Meta.
- **Medición:** el Píxel mide la navegación. El servidor envía «Inicio de compra» al registrar el pedido y «Compra» al **confirmarlo**, con los datos del cliente cifrados.
- **Campañas** (`/admin/campanas`, solo admin):
  - Métricas de Meta (inversión, ROAS, CPA, CPM, CTR, CPC).
  - **ROAS real**, calculado con pedidos confirmados.
  - Pausar, activar y cambiar el presupuesto diario, con un tope de `META_MAX_DAILY_BUDGET`. Todo queda registrado.
  - **Por niveles:** cada campaña es una tarjeta con su franja de salud («● Saliendo» o «⚠ No sale» y por qué) y el botón **Ver conjuntos y anuncios**. Ahí cada conjunto y cada anuncio (con miniatura) tiene su interruptor, su estado y sus cifras; el presupuesto diario se cambia donde viva (campaña o conjunto), con el mismo tope. Meta solo muestra un anuncio si están encendidos la campaña, su conjunto y el anuncio: pausar la campaña basta para detener todo («Campaign off» en Meta) y deja lo de adentro listo para volver con un clic. Los conjuntos y anuncios se piden a Meta solo al abrir la campaña (Meta limita las consultas por cuenta). Ni la tienda ni el Administrador de anuncios se actualizan solos: recarga para ver lo que cambió en el otro lado.
- **Parámetros de URL:** pega en cada anuncio los que muestra el panel. Sin ellos, el pedido no se asocia a su campaña. Las campañas creadas desde la tienda los llevan solos.
- **Crear campañas desde la tienda** (`/admin/campanas` → «＋ Nueva campaña», solo admin; spec 003):
  1. **Borrador:** tipo (Ventas con imagen o carrusel, o Catálogo Advantage+), evento de optimización, presupuesto diario (tope `META_MAX_DAILY_BUDGET`), fechas, edad y género, productos del catálogo y textos. Precio y foto salen del catálogo.
  2. **Revisión:** ✕ bloquea (agotada, oculta, sin foto, fuera del catálogo de Meta, falta configuración); ⚠ advierte (sin control de stock, textos largos, sin Instagram).
  3. **Publicar en pausa:** crea campaña, conjunto, creativo y anuncio en Meta, todo en pausa. Si Meta falla a la mitad, queda «Publicación incompleta» con el motivo; «Reintentar» sigue donde quedó sin duplicar.
  4. **Activar:** vuelve a revisar el stock y activa. Después se opera en la tabla de Campañas (marca «✎ Desde la tienda»).
  - Editar una campaña ya publicada (textos, público) se hace en el Administrador de anuncios.
  - Los borradores del Administrador de anuncios **no** se ven en la tienda: Meta no los entrega por la API.
  - Fuera de producción «Publicar» solo muestra lo que se enviaría (salvo `META_ADS_SANDBOX=1`).
  - Variables: `META_PAGE_ID` (obligatoria para publicar), `META_INSTAGRAM_ID` y `META_MARGEN_BRUTO` (opcionales).
- **Probar eventos:** define `META_TEST_EVENT_CODE` mientras pruebas y quítalo después.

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
  3. Agrega la variable `AWS_ROLE_ARN` con el valor de `terraform output vercel_role_arn` (en Production y Preview), además de `AWS_REGION`, `S3_BUCKET`, `S3_PUBLIC_URL`, `PEDIDOS_TABLE`, `ADMIN_OPERADORES` y `ADMIN_SESSION_SECRET`. Opcionales: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SITE_URL`, y en Production `CRON_SECRET` y `RETENCION_DIAS`. **No** pongas `AWS_PROFILE` ni llaves de acceso.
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
