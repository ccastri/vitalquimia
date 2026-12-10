# Pedidos de la tienda. Cada pedido del checkout queda aquí (antes de abrir WhatsApp) y se gestiona en /admin/pedidos.
# Pago por uso: con el volumen de la tienda cuesta centavos al mes.
#
# Ítem: id (VQ-AAMMDD-XXXX), tipo = "pedido", creado (ISO), estado, cliente{…}, items[…], subtotal, pago…
# Concurrencia: cada pedido es un ítem propio con escritura condicional (no hay contadores compartidos);
# un reenvío del mismo checkout no duplica (marca "intento#<uuid>" en la misma transacción) y el cambio
# de estado en /admin solo se aplica si nadie lo cambió antes (bloqueo optimista).
# Índice "por_fecha": todos los pedidos (tipo = "pedido") ordenados por `creado`, para listar los más recientes.
resource "aws_dynamodb_table" "orders" {
  name         = var.orders_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  attribute {
    name = "tipo"
    type = "S"
  }

  attribute {
    name = "creado"
    type = "S"
  }

  global_secondary_index {
    name            = "por_fecha"
    projection_type = "ALL"

    key_schema {
      attribute_name = "tipo"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "creado"
      key_type       = "RANGE"
    }
  }

  # Recuperación a cualquier segundo de los últimos 35 días (datos de clientes: no se pueden perder).
  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  # Las marcas de idempotencia ("intento#<uuid>", una por envío del checkout) se borran solas al día.
  # Los pedidos no tienen `expira`: nunca se borran.
  ttl {
    attribute_name = "expira"
    enabled        = true
  }

  deletion_protection_enabled = true
}
