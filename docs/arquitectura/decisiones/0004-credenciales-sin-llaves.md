# 0004 · Credenciales de AWS sin llaves

- **Estado:** Aceptada
- **Fecha:** 2026-11 (documentada el 2026-12-10)

## Decisión
En Vercel, rol IAM asumido por OIDC (`AWS_ROLE_ARN`). En el Mac, perfiles SSO temporales (`aws sso login`). No existen
IAM users ni access keys. Los permisos se limitan por prefijo (`productos/*`, `catalogo/*`) y por tabla.

## Consecuencias
- Un agente en local necesita que el dueño renueve la sesión SSO; si expira, la tienda cae al catálogo de respaldo y las
  funciones de DynamoDB fallan: es esperado, no un error del código.
- Ampliar permisos es un cambio de `infra/` con `terraform apply`, que siempre aprueba el dueño.
