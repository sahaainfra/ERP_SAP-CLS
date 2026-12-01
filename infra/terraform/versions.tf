# PACK-58 (ADR-812): one ERP environment (staging or production) on AWS in India. Nothing here is applied without the owner's written
# approval (pack scope: no cloud resources or spending without it). Usage:
#   terraform init
#   terraform plan -var-file=envs/staging.tfvars      # review; `apply` only after approval
# State: give a backend before the first apply (an S3 bucket with versioning and a DynamoDB lock table, in ap-south-1); until then the
# state is local and must not be lost.
terraform {
  required_version = ">= 1.9.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "= 5.94.1"
    }
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = local.tags }
  # a plan without an AWS account (review in CI or on a laptop): -var plan_offline=true; never with apply
  skip_credentials_validation = var.plan_offline
  skip_requesting_account_id  = var.plan_offline
  skip_metadata_api_check     = var.plan_offline
  skip_region_validation      = var.plan_offline
  access_key                  = var.plan_offline ? "plan-offline" : null
  secret_key                  = var.plan_offline ? "plan-offline" : null
}

# Off-host backups live in the second Indian region (Hyderabad): another region, still in India (DPDP Act data residency).
provider "aws" {
  alias  = "backup"
  region = var.backup_region
  default_tags { tags = local.tags }
  skip_credentials_validation = var.plan_offline
  skip_requesting_account_id  = var.plan_offline
  skip_metadata_api_check     = var.plan_offline
  skip_region_validation      = var.plan_offline
  access_key                  = var.plan_offline ? "plan-offline" : null
  secret_key                  = var.plan_offline ? "plan-offline" : null
}

# Route 53 health-check metrics exist only in us-east-1, so the uptime alarm and its topic are created there.
provider "aws" {
  alias  = "global"
  region = "us-east-1"
  default_tags { tags = local.tags }
  skip_credentials_validation = var.plan_offline
  skip_requesting_account_id  = var.plan_offline
  skip_metadata_api_check     = var.plan_offline
  skip_region_validation      = var.plan_offline
  access_key                  = var.plan_offline ? "plan-offline" : null
  secret_key                  = var.plan_offline ? "plan-offline" : null
}
