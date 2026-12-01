# ---------------------------------------------------------------- logs and uptime
# Container logs are shipped by Fluent Bit on the host (docker-compose.yml, profile "hosted"; infra/logging/fluent-bit.conf).
resource "aws_cloudwatch_log_group" "app" {
  name              = "/erp/${var.environment}"
  retention_in_days = var.environment == "production" ? 400 : 30 # production: over a year (audit, CERT-In 180-day minimum)
}

# Uptime: Route 53 checks /health/live over HTTPS from several AWS locations every 30 s and expects the body to say "ok".
resource "aws_route53_health_check" "live" {
  fqdn              = var.domain
  port              = 443
  type              = "HTTPS_STR_MATCH"
  resource_path     = "/health/live"
  search_string     = "ok"
  request_interval  = 30
  failure_threshold = 3
  tags              = { Name = "${local.name}-live" }
}
resource "aws_sns_topic" "uptime" {
  provider = aws.global
  name     = "${local.name}-uptime"
}
resource "aws_sns_topic_subscription" "uptime_email" {
  provider  = aws.global
  topic_arn = aws_sns_topic.uptime.arn
  protocol  = "email"
  endpoint  = var.alert_email
}
resource "aws_cloudwatch_metric_alarm" "down" {
  provider            = aws.global
  alarm_name          = "${local.name}-down"
  alarm_description   = "ERP ${var.environment} does not answer /health/live (runbook incident-response.md)"
  namespace           = "AWS/Route53"
  metric_name         = "HealthCheckStatus"
  dimensions          = { HealthCheckId = aws_route53_health_check.live.id }
  statistic           = "Minimum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.uptime.arn]
  ok_actions          = [aws_sns_topic.uptime.arn]
}
