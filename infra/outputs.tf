output "bucket" {
  value = aws_s3_bucket.catalog.bucket
}

output "s3_public_url" {
  description = "Valor de S3_PUBLIC_URL."
  value       = "https://${aws_cloudfront_distribution.photos.domain_name}"
}

output "orders_table" {
  description = "Valor de PEDIDOS_TABLE."
  value       = aws_dynamodb_table.orders.name
}

output "vercel_role_arn" {
  description = "Valor de AWS_ROLE_ARN en Vercel (si se creó el rol)."
  value       = local.vercel_enabled ? aws_iam_role.vercel[0].arn : null
}

output "env_local" {
  description = "Pégalo en .env.local (y agrega ADMIN_OPERADORES y ADMIN_SESSION_SECRET)."
  value       = <<-EOT
    AWS_REGION=${var.region}
    AWS_PROFILE=vitalquimia
    S3_BUCKET=${aws_s3_bucket.catalog.bucket}
    S3_PUBLIC_URL=https://${aws_cloudfront_distribution.photos.domain_name}
    PEDIDOS_TABLE=${aws_dynamodb_table.orders.name}
  EOT
}
