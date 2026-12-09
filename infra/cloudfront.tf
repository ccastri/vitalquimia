resource "aws_cloudfront_origin_access_control" "photos" {
  name                              = "${local.bucket_name}-oac"
  description                       = "CloudFront → bucket de fotos Vitalquimia"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# CDN de las fotos: S3_PUBLIC_URL = https://<dominio>. Solo sirve productos/* (el bucket lo garantiza).
resource "aws_cloudfront_distribution" "photos" {
  enabled         = true
  comment         = "Vitalquimia - fotos del catálogo"
  price_class     = var.cloudfront_price_class
  is_ipv6_enabled = true
  http_version    = "http2and3"

  origin {
    origin_id                = "s3-catalog"
    domain_name              = aws_s3_bucket.catalog.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.photos.id
  }

  default_cache_behavior {
    target_origin_id       = "s3-catalog"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id
    compress               = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}
