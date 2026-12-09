# Corre Terraform con el perfil SSO de administrador, p. ej.:
#   aws sso login --profile vitalquimia-admin
#   AWS_PROFILE=vitalquimia-admin terraform apply
provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project   = "vitalquimia"
      ManagedBy = "terraform"
    }
  }
}

# IAM Identity Center vive en su propia región (puede ser distinta a la del bucket).
provider "aws" {
  alias  = "sso"
  region = coalesce(var.sso_region, var.region)

  default_tags {
    tags = {
      Project   = "vitalquimia"
      ManagedBy = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}
