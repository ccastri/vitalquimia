locals {
  bucket_name = var.bucket_name != "" ? var.bucket_name : "vitalquimia-catalogo-${data.aws_caller_identity.current.account_id}"
}

# Bucket privado: fotos en productos/ (públicas solo vía CloudFront) y el catálogo en catalogo/ (solo la app).
resource "aws_s3_bucket" "catalog" {
  bucket = local.bucket_name
}

resource "aws_s3_bucket_public_access_block" "catalog" {
  bucket                  = aws_s3_bucket.catalog.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "catalog" {
  bucket = aws_s3_bucket.catalog.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "catalog" {
  bucket = aws_s3_bucket.catalog.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

# Versionado: cada guardado del catálogo deja una versión anterior recuperable.
resource "aws_s3_bucket_versioning" "catalog" {
  bucket = aws_s3_bucket.catalog.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "catalog" {
  bucket     = aws_s3_bucket.catalog.id
  depends_on = [aws_s3_bucket_versioning.catalog]

  rule {
    id     = "versiones-antiguas"
    status = "Enabled"
    filter {}

    noncurrent_version_expiration {
      noncurrent_days           = 90
      newer_noncurrent_versions = 20
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

# El navegador del operador sube fotos directo al bucket con un POST firmado.
resource "aws_s3_bucket_cors_configuration" "catalog" {
  bucket = aws_s3_bucket.catalog.id
  cors_rule {
    allowed_origins = var.upload_origins
    allowed_methods = ["POST"]
    allowed_headers = ["*"]
    max_age_seconds = 3600
  }
}

data "aws_iam_policy_document" "bucket" {
  # CloudFront solo puede leer las fotos, nunca el catálogo (que incluye el costo).
  statement {
    sid       = "CloudFrontReadsPhotos"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.catalog.arn}/productos/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.photos.arn]
    }
  }

  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.catalog.arn, "${aws_s3_bucket.catalog.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "catalog" {
  bucket     = aws_s3_bucket.catalog.id
  policy     = data.aws_iam_policy_document.bucket.json
  depends_on = [aws_s3_bucket_public_access_block.catalog]
}
