output "public_ip" {
  description = "Point the domain's A record here."
  value       = aws_eip.app.public_ip
}
output "files_bucket" {
  description = "S3_BUCKET of infra/environments/<env>.env (STORAGE_DRIVER=s3, S3_REGION=ap-south-1)."
  value       = aws_s3_bucket.files.bucket
}
output "backups_bucket" {
  description = "Where infra/ansible copies the encrypted off-host backups."
  value       = aws_s3_bucket.backups.bucket
}
output "secret_name" {
  value = aws_secretsmanager_secret.app.name
}
output "log_group" {
  value = aws_cloudwatch_log_group.app.name
}
