variable "region" {
  description = "Región del bucket de fotos y catálogo."
  type        = string
  default     = "us-east-1"
}

variable "bucket_name" {
  description = "Nombre del bucket (único en todo AWS). Vacío = vitalquimia-catalogo-<id de la cuenta>."
  type        = string
  default     = ""
}

variable "upload_origins" {
  description = "Orígenes desde los que el panel /admin sube fotos (CORS). Sin '/' final."
  type        = list(string)
  default     = ["http://localhost:3000"]

  validation {
    condition     = alltrue([for o in var.upload_origins : can(regex("^https?://[^/]+$", o))])
    error_message = "Cada origen debe ser como https://vitalquimia.com (sin ruta ni '/' final)."
  }
}

variable "orders_table_name" {
  description = "Nombre de la tabla DynamoDB de pedidos (en la misma región que el bucket)."
  type        = string
  default     = "vitalquimia-pedidos"
}

variable "cloudfront_price_class" {
  description = "PriceClass_100 = Norte América y Europa (más barato); PriceClass_All = todo el mundo con mejor latencia en Suramérica."
  type        = string
  default     = "PriceClass_All"
}

# ------------------------------------------------------------------ IAM Identity Center

variable "sso_region" {
  description = "Región donde activaste IAM Identity Center. Vacío = la misma que `region`."
  type        = string
  default     = ""
}

variable "sso_usernames" {
  description = "Usuarios de Identity Center que reciben el rol VitalquimiaCatalogo (para `pnpm migrar` y `pnpm dev`). Vacío = no se crea el permission set."
  type        = list(string)
  default     = []
}

# ------------------------------------------------------------------ Producción en Vercel (opcional)

variable "vercel_team_slug" {
  description = "Slug del equipo de Vercel para federación OIDC (sin llaves). Vacío = no se crea el rol."
  type        = string
  default     = ""
}

variable "vercel_project_name" {
  description = "Nombre del proyecto en Vercel."
  type        = string
  default     = "vitalquimia"
}

variable "vercel_environments" {
  description = "Entornos de Vercel que pueden asumir el rol."
  type        = list(string)
  default     = ["production", "preview"]
}

variable "create_oidc_provider" {
  description = "false si la cuenta ya tiene el proveedor OIDC de oidc.vercel.com/<slug> (solo puede existir uno; p. ej. creado por VETA)."
  type        = bool
  default     = true
}
