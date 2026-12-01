# ---------------------------------------------------------------- object storage for files (PACK-57: STORAGE_DRIVER=s3)
resource "aws_s3_bucket" "files" {
  bucket = "${local.name}-files-${var.region}"
}
resource "aws_s3_bucket_public_access_block" "files" {
  bucket                  = aws_s3_bucket.files.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_ownership_controls" "files" {
  bucket = aws_s3_bucket.files.id
  rule { object_ownership = "BucketOwnerEnforced" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "files" {
  bucket = aws_s3_bucket.files.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
    bucket_key_enabled = true
  }
}
resource "aws_s3_bucket_versioning" "files" {
  bucket = aws_s3_bucket.files.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_lifecycle_configuration" "files" {
  bucket = aws_s3_bucket.files.id
  rule {
    id     = "old-versions-and-abandoned-uploads"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 90 }
    abort_incomplete_multipart_upload { days_after_initiation = 2 }
  }
}
resource "aws_s3_bucket_policy" "files_tls_only" {
  bucket = aws_s3_bucket.files.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyPlainHttp"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.files.arn, "${aws_s3_bucket.files.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

# ---------------------------------------------------------------- off-host backups (PACK-49 manifests), Hyderabad, object lock
resource "aws_s3_bucket" "backups" {
  provider            = aws.backup
  bucket              = "${local.name}-backups-${var.backup_region}"
  object_lock_enabled = true
}
resource "aws_s3_bucket_public_access_block" "backups" {
  provider                = aws.backup
  bucket                  = aws_s3_bucket.backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "backups" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backups.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backups.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
# A backup cannot be deleted or overwritten before its retention ends (protection against ransomware and mistakes). The copies are also
# encrypted with BACKUP_KEY before they leave the host (PACK-49), so the bucket never holds readable data.
resource "aws_s3_bucket_object_lock_configuration" "backups" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backups.id
  rule {
    default_retention {
      mode = "COMPLIANCE"
      days = var.backup_retention_days
    }
  }
}
resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backups.id
  rule {
    id     = "infrequent-access-then-expire"
    status = "Enabled"
    filter {}
    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }
    noncurrent_version_expiration { noncurrent_days = var.backup_retention_days + 1 }
    expiration { days = 365 }
  }
}

# ---------------------------------------------------------------- the files themselves, off-host (PACK-58 for D-926)
# With STORAGE_DRIVER=s3 the uploaded files are not in the application's backup (it copies STORAGE_PATH only). Every new or changed object
# of the files bucket is therefore replicated to a bucket in Hyderabad, with versioning, so a lost bucket or a deleted object can be
# recovered there. Deletions are not replicated (delete markers stay in Mumbai), and old versions expire after 90 days.
resource "aws_s3_bucket" "files_replica" {
  provider = aws.backup
  bucket   = "${local.name}-files-replica-${var.backup_region}"
}
resource "aws_s3_bucket_public_access_block" "files_replica" {
  provider                = aws.backup
  bucket                  = aws_s3_bucket.files_replica.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "files_replica" {
  provider = aws.backup
  bucket   = aws_s3_bucket.files_replica.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "files_replica" {
  provider = aws.backup
  bucket   = aws_s3_bucket.files_replica.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_s3_bucket_lifecycle_configuration" "files_replica" {
  provider = aws.backup
  bucket   = aws_s3_bucket.files_replica.id
  rule {
    id     = "infrequent-access-old-versions-expire"
    status = "Enabled"
    filter {}
    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }
    noncurrent_version_expiration { noncurrent_days = 90 }
  }
}
data "aws_iam_policy_document" "s3_replication_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["s3.amazonaws.com"]
    }
  }
}
resource "aws_iam_role" "replication" {
  name               = "${local.name}-files-replication"
  assume_role_policy = data.aws_iam_policy_document.s3_replication_assume.json
}
data "aws_iam_policy_document" "replication" {
  statement {
    actions   = ["s3:GetReplicationConfiguration", "s3:ListBucket"]
    resources = [aws_s3_bucket.files.arn]
  }
  statement {
    actions   = ["s3:GetObjectVersionForReplication", "s3:GetObjectVersionAcl", "s3:GetObjectVersionTagging"]
    resources = ["${aws_s3_bucket.files.arn}/*"]
  }
  statement {
    actions   = ["s3:ReplicateObject", "s3:ReplicateTags"]
    resources = ["${aws_s3_bucket.files_replica.arn}/*"]
  }
}
resource "aws_iam_role_policy" "replication" {
  name   = "${local.name}-files-replication"
  role   = aws_iam_role.replication.id
  policy = data.aws_iam_policy_document.replication.json
}
resource "aws_s3_bucket_replication_configuration" "files" {
  depends_on = [aws_s3_bucket_versioning.files, aws_s3_bucket_versioning.files_replica]
  bucket     = aws_s3_bucket.files.id
  role       = aws_iam_role.replication.arn
  rule {
    id     = "all-files-to-hyderabad"
    status = "Enabled"
    filter {}
    delete_marker_replication { status = "Disabled" }
    destination {
      bucket        = aws_s3_bucket.files_replica.arn
      storage_class = "STANDARD"
    }
  }
}
