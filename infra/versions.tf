terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Estado remoto en S3 con bloqueo nativo (archivo .tflock, sin DynamoDB).
  # El bucket no lo administra este proyecto: debe existir antes de `terraform init`.
  backend "s3" {
    bucket       = "valq-dev-us-east-2"
    key          = "vitalquimia/infra/terraform.tfstate"
    region       = "us-east-2"
    encrypt      = true
    use_lockfile = true
  }
}
