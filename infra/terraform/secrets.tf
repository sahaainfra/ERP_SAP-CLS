# ---------------------------------------------------------------- secrets (docs/erp/SECRETS.md)
# One JSON secret per environment holds every key the application reads (AUTH_SECRET, VAULT_KEY, FILE_URL_SECRET, HEALTH_TOKEN,
# BACKUP_KEY, REDIS_PASSWORD, PUSH_VAPID_*). Terraform creates the empty container only: the values are put by an operator with
# `aws secretsmanager put-secret-value` (runbook rotate-secrets.md) and never appear in code, state or a plan.
# The host reads them through its role at start-up (infra/ansible/site.yml writes /etc/erp/secrets.env, 0600 root).
resource "aws_secretsmanager_secret" "app" {
  name                    = "erp/${var.environment}/app"
  description             = "ERP ${var.environment}: application secrets (one JSON object); values set by an operator, rotated per runbook"
  recovery_window_in_days = 30
}
