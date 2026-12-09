# Permission set "VitalquimiaCatalogo" en IAM Identity Center: credenciales temporales para tu Mac,
# limitadas al bucket. Se crea solo si `sso_usernames` tiene al menos un usuario.
locals {
  sso_enabled = length(var.sso_usernames) > 0
}

data "aws_ssoadmin_instances" "this" {
  count    = local.sso_enabled ? 1 : 0
  provider = aws.sso
}

locals {
  sso_instance_arn  = local.sso_enabled ? one(data.aws_ssoadmin_instances.this[0].arns) : null
  identity_store_id = local.sso_enabled ? one(data.aws_ssoadmin_instances.this[0].identity_store_ids) : null
}

resource "aws_ssoadmin_permission_set" "catalog" {
  count            = local.sso_enabled ? 1 : 0
  provider         = aws.sso
  name             = "VitalquimiaCatalogo"
  description      = "Migración y desarrollo del catálogo Vitalquimia (solo el bucket)"
  instance_arn     = local.sso_instance_arn
  session_duration = "PT8H"
}

resource "aws_ssoadmin_permission_set_inline_policy" "catalog" {
  count              = local.sso_enabled ? 1 : 0
  provider           = aws.sso
  instance_arn       = local.sso_instance_arn
  permission_set_arn = aws_ssoadmin_permission_set.catalog[0].arn
  inline_policy      = data.aws_iam_policy_document.app.json
}

data "aws_identitystore_user" "operators" {
  for_each          = toset(var.sso_usernames)
  provider          = aws.sso
  identity_store_id = local.identity_store_id

  alternate_identifier {
    unique_attribute {
      attribute_path  = "UserName"
      attribute_value = each.value
    }
  }
}

resource "aws_ssoadmin_account_assignment" "catalog" {
  for_each           = data.aws_identitystore_user.operators
  provider           = aws.sso
  instance_arn       = local.sso_instance_arn
  permission_set_arn = aws_ssoadmin_permission_set.catalog[0].arn
  principal_type     = "USER"
  principal_id       = each.value.user_id
  target_type        = "AWS_ACCOUNT"
  target_id          = data.aws_caller_identity.current.account_id

  depends_on = [aws_ssoadmin_permission_set_inline_policy.catalog]
}
