# Infraestructura de Vitalquimia (Terraform)

Crea en AWS todo lo que necesita el catálogo:

| Recurso | Para qué |
|---|---|
| Bucket S3 privado (`vitalquimia-catalogo-<cuenta>`) | Fotos en `productos/` y catálogo en `catalogo/catalogo.json`. Cifrado, versionado (cada guardado se puede recuperar 90 días) y solo HTTPS. |
| CORS del bucket | Permite que el panel `/admin` suba fotos desde los dominios de `upload_origins`. |
| CloudFront + Origin Access Control | Sirve las fotos con HTTPS y caché. **Solo puede leer `productos/*`**: el JSON del catálogo (con el costo) nunca es público. |
| Tabla DynamoDB `vitalquimia-pedidos` | Pedidos del checkout (datos de entrega del cliente, productos, total y estado). Pago por uso, cifrada, con recuperación a cualquier punto de los últimos 35 días y protección contra borrado. |
| Permission set `VitalquimiaCatalogo` (IAM Identity Center) | Credenciales temporales para tu Mac (`pnpm migrar`, `pnpm dev`), limitadas a este bucket. |
| Rol `vitalquimia-vercel` + proveedor OIDC (opcional) | Producción en Vercel sin llaves. |

No se crea ningún IAM user ni ninguna access key.

## 0. Antes de empezar (una sola vez, con la cuenta root)

1. Activa el **MFA** de root y verifica que la root no tenga access keys.
2. Activa **IAM Identity Center** y anota su región.
3. Crea tu usuario en Identity Center (*Users → Add user*) y acepta la invitación del correo (clave + MFA).
4. Crea el permission set predefinido **AdministratorAccess** y asígnalo a tu usuario en tu cuenta (*AWS accounts → Assign users or groups*).
5. Cierra la sesión de root. Desde aquí todo se hace con tu usuario.

## 1. Perfiles SSO en tu Mac

```bash
aws configure sso --profile vitalquimia-admin
```

Elige el rol **AdministratorAccess**. Lo usa Terraform para crear los recursos.
Datos que pide: *SSO start URL* (`https://d-….awsapps.com/start`, está en el Dashboard de Identity Center), *SSO region* (donde activaste Identity Center) y *scopes* (Enter).

## 2. Variables

```bash
cd Vitalquimia/infra
cp terraform.tfvars.example terraform.tfvars
```

Edita `terraform.tfvars`: región, dominios de la tienda (`upload_origins`), región de SSO (`us-east-2`) y tu nombre de usuario de Identity Center en `sso_usernames`.

## 3. Crear la infraestructura

```bash
aws sso login --profile vitalquimia-admin
export AWS_PROFILE=vitalquimia-admin
terraform init
./tf.sh plan       # revisa lo que va a crear
./tf.sh apply
```

`./tf.sh` es `terraform` con una verificación previa: si falta `AWS_PROFILE` o la sesión SSO venció, se detiene y te dice qué comando ejecutar. Úsalo en vez de `terraform` (acepta los mismos argumentos).

CloudFront tarda unos minutos en quedar activo la primera vez.

## 4. Perfil de mínimos permisos para la app

Una vez creado el permission set, configura el perfil que usan la migración y `pnpm dev`:

```bash
aws configure sso --profile vitalquimia
```

Esta vez elige el rol **VitalquimiaCatalogo**. Luego:

```bash
terraform output -raw env_local
```

Pega el resultado en `../vitalquimia/.env.local` y sigue con la migración (README principal).

## Cambios posteriores

- **Tabla de pedidos:** `terraform apply` crea `vitalquimia-pedidos` y da permiso a la app (SSO y rol de Vercel) para crear, leer, listar y cambiar el estado de los pedidos; no para borrarlos. Agrega `PEDIDOS_TABLE=vitalquimia-pedidos` a `.env.local` y a Vercel (Production y Preview) y vuelve a desplegar.

- **Agregar el dominio de la tienda** (para subir fotos desde producción): añádelo a `upload_origins` y ejecuta `terraform apply`.
- **Dar acceso a otro desarrollador:** créalo en Identity Center y agrégalo a `sso_usernames`. Los operadores del panel `/admin` no necesitan cuenta de AWS.
- **Vercel:** define `vercel_team_slug` (y `vercel_project_name`) y aplica. El ARN sale en `terraform output vercel_role_arn`.
  Si la cuenta ya tiene el proveedor `oidc.vercel.com/<slug>` (solo puede existir uno por equipo; en la cuenta 905418447005 lo creó VETA),
  pon `create_oidc_provider = false` para reutilizarlo; si no, `apply` falla con `EntityAlreadyExists`.
- **Siempre con el perfil:** `AWS_PROFILE=vitalquimia-admin terraform …`. Sin él, Terraform usa las credenciales `[default]`
  de `~/.aws/credentials`, que son de otra cuenta, y el estado en `valq-dev-us-east-2` responde AccessDenied.

## Estado de Terraform

El estado se guarda en S3, en `s3://valq-dev-us-east-2/vitalquimia/infra/terraform.tfstate` (us-east-2), cifrado y con bloqueo nativo (`use_lockfile`): si dos personas ejecutan `apply` a la vez, la segunda espera. Ver `versions.tf`.

- Ese bucket **no** lo crea este proyecto; ya debe existir.
- Mantén activado el **versionado** del bucket de estado: si un `apply` deja el estado corrupto, puedes volver a la versión anterior.
- El rol `VitalquimiaCatalogo` no tiene acceso a ese bucket; solo el perfil de administrador puede leer o modificar el estado.

## Borrar todo

`terraform destroy` falla mientras el bucket tenga fotos (para evitar accidentes). Vacíalo primero desde la consola si de verdad quieres borrarlo.
