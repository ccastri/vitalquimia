# Permisos mínimos de la app y de `pnpm migrar`. Los usan el permission set de SSO y el rol de Vercel.
data "aws_iam_policy_document" "app" {
  statement {
    sid       = "Photos"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.catalog.arn}/productos/*"]
  }

  statement {
    sid       = "CatalogJson"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${aws_s3_bucket.catalog.arn}/catalogo/*"]
  }

  # Permite distinguir "no existe" (404) de "sin permiso" (403).
  statement {
    sid       = "List"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.catalog.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["productos/*", "catalogo/*"]
    }
  }
}
