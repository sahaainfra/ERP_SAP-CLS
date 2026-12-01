variable "environment" {
  description = "staging or production"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}
variable "region" {
  description = "Primary region: Asia Pacific (Mumbai)."
  type        = string
  default     = "ap-south-1"
}
variable "backup_region" {
  description = "Region of the off-host backups: Asia Pacific (Hyderabad), still in India."
  type        = string
  default     = "ap-south-2"
}
variable "domain" {
  description = "Public host name of the environment, for example erp.example.in (the DNS record is managed where the domain is)."
  type        = string
}
variable "instance_type" {
  description = "VM size (docs/erp/hosting/COST.md)."
  type        = string
}
variable "ami_id" {
  description = "Ubuntu 24.04 LTS AMI of the region (Canonical's, looked up when the environment is created; pinned so a plan is repeatable)."
  type        = string
}
variable "root_volume_gb" {
  type    = number
  default = 60
}
variable "admin_cidrs" {
  description = "Addresses allowed to reach SSH. Empty: no SSH from the internet (use SSM Session Manager)."
  type        = list(string)
  default     = []
}
variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}
variable "backup_retention_days" {
  description = "Object-lock retention of each off-host backup (compliance mode: nobody can delete it earlier, not even the root account)."
  type        = number
  default     = 35
}
variable "snapshot_retain_count" {
  description = "Daily EBS snapshots kept."
  type        = number
  default     = 14
}
variable "alert_email" {
  description = "Where the uptime alarm is sent (the on-call address)."
  type        = string
}
variable "plan_offline" {
  description = "Plan without an AWS account (no credentials, no API calls); for review only, never with apply."
  type        = bool
  default     = false
}
