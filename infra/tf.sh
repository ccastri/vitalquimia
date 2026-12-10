#!/usr/bin/env bash
# Ejecuta Terraform con las credenciales correctas, o explica qué falta.
#   ./tf.sh plan
#   ./tf.sh apply
# Sin AWS_PROFILE, Terraform usa las credenciales [default] (otra cuenta) o ninguna, y falla con
# "No valid credential sources found" o AccessDenied en el bucket del estado.
set -euo pipefail
cd "$(dirname "$0")"

PERFIL_ESPERADO="vitalquimia-admin"

if [[ -z "${AWS_PROFILE:-}" ]]; then
  cat >&2 <<EOF

  ⚠  Falta la variable AWS_PROFILE.
     Terraform necesita el perfil de administrador de Vitalquimia. Defínelo en esta terminal:

       export AWS_PROFILE=$PERFIL_ESPERADO

     o en el mismo comando:

       AWS_PROFILE=$PERFIL_ESPERADO ./tf.sh $*

EOF
  exit 1
fi

if [[ "$AWS_PROFILE" != "$PERFIL_ESPERADO" ]]; then
  echo "  ⚠  AWS_PROFILE=$AWS_PROFILE. Para Terraform se usa $PERFIL_ESPERADO (el perfil de la app no tiene permisos para crear recursos)." >&2
fi

if ! aws sts get-caller-identity >/dev/null 2>&1; then
  cat >&2 <<EOF

  ⚠  La sesión de AWS del perfil $AWS_PROFILE está vencida o no existe. Renuévala con:

       aws sso login --profile $AWS_PROFILE

EOF
  exit 1
fi

echo "  ✓ Perfil AWS: $AWS_PROFILE" >&2
exec terraform "$@"
