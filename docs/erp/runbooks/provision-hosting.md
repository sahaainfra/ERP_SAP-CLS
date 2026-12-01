# Runbook: provision a hosted environment (PACK-58, ADR-812)

> **Nothing here runs without the owner's written approval.** Creating the AWS account and resources starts billing: see
> `docs/erp/hosting/COST.md`. Option A, one VM per environment, is the only option the application supports today.

## What is in the repository
| Piece | Where | What it does |
|---|---|---|
| Cloud resources | `infra/terraform/` (`envs/staging.tfvars`, `envs/production.tfvars`) | The resources, described in **Pieces** below. |
| Host configuration | `infra/ansible/site.yml`, `group_vars/` | The host setup, described in **Pieces** below. |
| Containers | `docker-compose.yml` | Two app slots (blue and green), nginx and ClamAV. The `hosted` profile adds Redis and log shipping. |
| Log shipping | `infra/logging/fluent-bit.conf` | Container logs go to the CloudWatch log group `/erp/<env>`. |
| Secret fetcher | `infra/ansible/files/erp-fetch-secrets` | Reads the secret before every start of the service and refuses to start if a key is missing. |
| Anonymised staging seed | `scripts/anonymise_db.mjs` | Makes an anonymised copy and a manifest. Ansible refuses a seed without a passing manifest. |
| Checks | `scripts/secrets_check.mjs`, `scripts/hosting_cost.mjs --check`, `pack-reports/tools/tf_static_check.py` | Secrets register and rotation runbook; cost table; Terraform syntax and references. |

### Pieces
- **Terraform** (cloud resources):
  - network and firewall;
  - an encrypted VM using IMDSv2;
  - an S3 bucket for files, with SSE, versioning and TLS only, replicated to Hyderabad;
  - an off-host backup bucket in Hyderabad with object lock;
  - daily EBS snapshots;
  - Secrets Manager;
  - a least-privilege host role and Session Manager access;
  - a CloudWatch log group;
  - an uptime check and alarm.
- **Ansible** (host configuration):
  - packages, firewall and automatic security updates;
  - the secret fetcher;
  - TLS (Let's Encrypt) and renewal;
  - the systemd unit;
  - nightly backup with an hourly off-host sync;
  - log retention;
  - the gated staging seed.

## Steps (per environment, staging first)
1. **Prerequisites:**
   - the owner's approval;
   - an AWS account (an Indian billing entity for GST invoices);
   - an IAM user or SSO role for the operator;
   - the domain's DNS;
   - `terraform` 1.10 and `ansible` 11 on the operator's machine.
2. **Plan:** run `cd infra/terraform && terraform init && terraform plan -var-file=envs/staging.tfvars -out staging.plan`.
   - Before running, fill in the values in the tfvars file: `domain`, `ami_id` (Canonical's Ubuntu 24.04 LTS for ap-south-1), `alert_email` and `admin_cidrs`.
   - Add a remote state backend first (`versions.tf` explains).
   - Review the plan with a second person.
3. **Apply:** `terraform apply staging.plan`, then note the outputs: public IP, buckets, secret name, log group.
4. **DNS:** point the domain's A record at `public_ip`.
5. **Secrets:** put the JSON secret, following `docs/erp/runbooks/rotate-secrets.md` step 1.
   - The keys are those of `infra/ansible/group_vars/all.yml` → `erp_required_secrets`, plus the optional ones from `docs/erp/SECRETS.md`.
   - Generate each value with `openssl rand -base64 48`, and use a different one per environment.
6. **Settings:** fill `infra/environments/<env>.env` for the object store (PACK-57: `STORAGE_DRIVER=s3`, `S3_BUCKET=<files_bucket>`, `S3_REGION=ap-south-1`, no keys: the host role is used). Run `node scripts/env_parity.mjs`.
7. **Dry run:** run `ansible-playbook -i infra/ansible/inventory.ini infra/ansible/site.yml --limit staging --check --diff`. Set the host names in `inventory.ini` and `group_vars/<env>.yml` first.
8. **Configure:** run the same command without `--check`. The service starts and the readiness check (`/health/ready`) must answer 200 with ClamAV `ok`.
9. **Seed staging, with anonymised data only:**
   - On a machine allowed to hold production data, run `node scripts/anonymise_db.mjs --from <copy of production> --out staging-seed.sqlite`. It must end with "Anonymised copy".
   - Then run `ansible-playbook ... --limit staging --tags staging_seed -e erp_seed_file=staging-seed.sqlite`. The play refuses a file whose manifest is missing, whose checksum differs, or that reports any residual personal data.
   - Uploaded files are not copied to staging.
10. **Verify:**
    - `node scripts/remote_smoke.mjs --base https://<domain>` (PACK-50);
    - the uptime alarm is in state OK;
    - a log line appears in `/erp/<env>`;
    - `aws s3 ls s3://<backups_bucket>/<env>/` lists the first copy after 01:41 + 1 h.
11. **Record:** run the DR drill (`docs/erp/dr/DRILL_LOG.md`) against the new host within its first week.

## Rollback
- **Configuration:** run the playbook again from the previous commit.
- **Resources:** run `terraform destroy` for that environment. The backup bucket's object lock keeps each copy for its retention, even from the root account; that is intended.
