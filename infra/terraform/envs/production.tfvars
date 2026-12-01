# Production (docs/erp/hosting/COST.md, option A). The domain, AMI and e-mail are set when the account exists (D-009).
environment    = "production"
domain         = "erp.example.in"
instance_type  = "m7i.xlarge"
ami_id         = "ami-00000000000000000" # Canonical Ubuntu 24.04 LTS amd64 of ap-south-1, looked up at creation
root_volume_gb = 100
alert_email    = "oncall@example.in"
backup_retention_days = 35
