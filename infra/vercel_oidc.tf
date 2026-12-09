# Producción en Vercel sin llaves: Vercel firma un token OIDC por despliegue y AWS lo cambia por
# credenciales temporales de este rol. Se crea solo si `vercel_team_slug` no está vacío.
# Requiere activar "Secure backend access with OIDC federation" (modo Team) en el proyecto de Vercel.
locals {
  vercel_enabled = var.vercel_team_slug != ""
  vercel_issuer  = "oidc.vercel.com/${var.vercel_team_slug}"
  # El proveedor es uno por equipo de Vercel en la cuenta: si ya existe (lo creó VETA), se reutiliza su ARN.
  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.vercel[0].arn : "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/${local.vercel_issuer}"
}

resource "aws_iam_openid_connect_provider" "vercel" {
  count          = local.vercel_enabled && var.create_oidc_provider ? 1 : 0
  url            = "https://${local.vercel_issuer}"
  client_id_list = ["https://vercel.com/${var.vercel_team_slug}"]
}

data "aws_iam_policy_document" "vercel_trust" {
  count = local.vercel_enabled ? 1 : 0

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "${local.vercel_issuer}:aud"
      values   = ["https://vercel.com/${var.vercel_team_slug}"]
    }
    # Solo este proyecto y estos entornos.
    condition {
      test     = "StringLike"
      variable = "${local.vercel_issuer}:sub"
      values = [
        for env in var.vercel_environments :
        "owner:${var.vercel_team_slug}:project:${var.vercel_project_name}:environment:${env}"
      ]
    }
  }
}

resource "aws_iam_role" "vercel" {
  count                = local.vercel_enabled ? 1 : 0
  name                 = "vitalquimia-vercel"
  description          = "Rol que asume la tienda en Vercel vía OIDC"
  assume_role_policy   = data.aws_iam_policy_document.vercel_trust[0].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy" "vercel" {
  count  = local.vercel_enabled ? 1 : 0
  name   = "catalogo"
  role   = aws_iam_role.vercel[0].id
  policy = data.aws_iam_policy_document.app.json
}
