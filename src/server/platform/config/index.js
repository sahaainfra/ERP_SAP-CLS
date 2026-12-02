import { z } from 'zod';

const ENVIRONMENTS = ['development', 'test', 'staging', 'production'];

const schema = z.object({
  NODE_ENV: z.enum(ENVIRONMENTS),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1),
  // PACK-54 (ADR-809): the database engine. sqlite is the only one the whole application runs on; postgres is refused until every module is on
  // the async data access layer (scripts/db_inventory.mjs counts what is left), and is used today only by tests through PG_TEST_URL.
  DB_ENGINE: z.enum(['sqlite', 'postgres']).default('sqlite'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// connection string').optional(),
  ERP_ENVIRONMENT: z.enum(ENVIRONMENTS).optional(),
  AUTH_MODE: z.enum(['dev-headers', 'iam']).default('dev-headers'),
  ERP_DEMO_SEED: z.enum(['true', 'false']).default('false'),
  // part 30.04: the simulation sandbox (its own database; nothing leaves it)
  ERP_SANDBOX: z.enum(['true', 'false']).default('false'),
  STORAGE_PATH: z.string().min(1).optional(),
  HEALTH_TOKEN: z.string().min(16, 'must be at least 16 characters').optional(),
  FILE_URL_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  PUBLIC_URL: z.string().url('must be a web address such as https://erp.example.com').optional(),
  VAULT_KEY: z.string().min(32, 'must be at least 32 characters').optional(),
  // part 29.06: the second location backups are copied to (another disk, mount or region), and the key their copies are encrypted with
  BACKUP_OFFSITE_DIR: z.string().min(1).optional(),
  BACKUP_KEY: z.string().min(32, 'must be at least 32 characters').optional(),
  AUTH_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  APP_URL: z.string().url('must be a full URL such as https://erp.example.com').optional(),
  CLAMAV_HOST: z.string().min(1).optional(),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  // PACK-57 (ADR-811): where stored files live. local = the folder STORAGE_PATH/files (the default); s3 = an S3-compatible bucket (AWS S3,
  // MinIO, Wasabi, an Indian-region provider) with server-side encryption. FILE_DELIVERY=redirect sends a download to a short-lived
  // presigned link of the bucket instead of streaming it through the application (s3 only; default proxy).
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  S3_ENDPOINT: z.string().url('must be the address of the object store, such as https://s3.ap-south-1.amazonaws.com').optional(),
  S3_PUBLIC_ENDPOINT: z.string().url('must be the address browsers use to reach the object store').optional(),
  S3_REGION: z.string().regex(/^[a-z0-9-]{2,40}$/, 'must be a region name such as ap-south-1').default('ap-south-1'),
  S3_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'must be a bucket name (3 to 63 lower-case letters, digits, dots and hyphens)').optional(),
  S3_PREFIX: z.string().regex(/^[A-Za-z0-9_\-./]{1,100}$/, 'must be a key prefix of letters, digits, _ - . /').optional(),
  S3_ACCESS_KEY_ID: z.string().min(3).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(8).optional(),
  S3_SESSION_TOKEN: z.string().min(8).optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).optional(),
  S3_SSE: z.enum(['AES256', 'aws:kms', 'none']).default('AES256'),
  S3_SSE_KMS_KEY_ID: z.string().min(1).optional(),
  S3_PART_SIZE_MB: z.coerce.number().int().min(5).max(512).default(16),
  S3_MULTIPART_THRESHOLD_MB: z.coerce.number().int().min(5).max(5120).default(32),
  FILE_DELIVERY: z.enum(['proxy', 'redirect']).default('proxy'),
  PUSH_VAPID_PUBLIC_KEY: z.string().regex(/^[A-Za-z0-9_-]{86,90}$/, 'must be the public VAPID key (65 bytes, base64url)').optional(),
  PUSH_VAPID_PRIVATE_KEY: z.string().regex(/^[A-Za-z0-9_-]{42,46}$/, 'must be the private VAPID key (32 bytes, base64url)').optional(),
  PUSH_SUBJECT: z.string().min(8).optional(),
  // PACK-73 (ADR-826): the Android app (Trusted Web Activity) that may open this site full screen. Digital Asset Links at
  // /.well-known/assetlinks.json name its package and the SHA-256 fingerprints of the certificates that sign it (the Play app-signing key
  // and, for side-loaded test builds, the upload key). Unset: the route answers 404 and the app shows the browser's address bar.
  ANDROID_APP_PACKAGE: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,9}$/, 'must be an Android package name such as in.example.erp.field').optional(),
  ANDROID_APP_CERT_SHA256: z.string().regex(/^([0-9A-F]{2}(:[0-9A-F]{2}){31})(,\s*[0-9A-F]{2}(:[0-9A-F]{2}){31})*$/i, 'must be one or more SHA-256 certificate fingerprints (AA:BB:...: 32 bytes), separated by commas').optional(),
});

export class ConfigError extends Error {
  constructor(problems) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Validate environment variables; throws ConfigError listing every problem (fail fast). */
export function loadConfig(env = process.env) {
  // D-910 (PACK-50): an empty variable is an unset one. Compose passes `${BACKUP_KEY:-}` as "" when the host has no value, and the minimum
  // length then refused it and the container restarted in a loop; a secret that is required is still required below.
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== '')));
  const problems = [];
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const name = issue.path.join('.');
      const missing = env[name] === undefined;
      problems.push(`${name}: ${missing ? 'is required but not set' : issue.message}. See .env.example.`);
    }
    throw new ConfigError(problems);
  }
  const c = parsed.data;
  const nodeEnv = c.NODE_ENV;
  const config = {
    nodeEnv,
    environment: c.ERP_ENVIRONMENT ?? nodeEnv,
    port: c.PORT,
    databasePath: c.DATABASE_PATH,
    dbEngine: c.DB_ENGINE,
    databaseUrl: c.DATABASE_URL ?? null,
    authMode: c.AUTH_MODE,
    demoSeed: c.ERP_DEMO_SEED === 'true',
    sandbox: c.ERP_SANDBOX === 'true',
    storagePath: c.STORAGE_PATH ?? null,
    healthToken: c.HEALTH_TOKEN ?? null,
    fileUrlSecret: c.FILE_URL_SECRET ?? null,
    publicUrl: c.PUBLIC_URL ?? null,
    vaultKey: c.VAULT_KEY ?? null,
    backupOffsiteDir: c.BACKUP_OFFSITE_DIR ?? null,
    backupKey: c.BACKUP_KEY ?? null,
    authSecret: c.AUTH_SECRET ?? null,
    appUrl: (c.APP_URL ?? '').replace(/\/+$/, '') || null,
    clamav: c.CLAMAV_HOST ? { host: c.CLAMAV_HOST, port: c.CLAMAV_PORT } : null,
    storage: {
      driver: c.STORAGE_DRIVER,
      delivery: c.FILE_DELIVERY,
      s3: c.STORAGE_DRIVER === 's3' ? {
        endpoint: c.S3_ENDPOINT ?? null, publicEndpoint: c.S3_PUBLIC_ENDPOINT ?? null, region: c.S3_REGION, bucket: c.S3_BUCKET ?? null, prefix: c.S3_PREFIX ?? '',
        accessKeyId: c.S3_ACCESS_KEY_ID ?? null, secretAccessKey: c.S3_SECRET_ACCESS_KEY ?? null, sessionToken: c.S3_SESSION_TOKEN ?? null,
        forcePathStyle: c.S3_FORCE_PATH_STYLE === undefined ? null : c.S3_FORCE_PATH_STYLE === 'true',
        sse: c.S3_SSE, kmsKeyId: c.S3_SSE_KMS_KEY_ID ?? null,
        partSize: c.S3_PART_SIZE_MB * 1024 * 1024, multipartThreshold: c.S3_MULTIPART_THRESHOLD_MB * 1024 * 1024,
      } : null,
    },
    // Web Push (part 03.06): the application's VAPID key pair; without it a production system offers no push, development makes its own
    androidApp: c.ANDROID_APP_PACKAGE && c.ANDROID_APP_CERT_SHA256 ? { packageName: c.ANDROID_APP_PACKAGE, fingerprints: c.ANDROID_APP_CERT_SHA256.split(',').map((f) => f.trim().toUpperCase()) } : null,
    push: c.PUSH_VAPID_PUBLIC_KEY && c.PUSH_VAPID_PRIVATE_KEY ? { publicKey: c.PUSH_VAPID_PUBLIC_KEY, privateKey: c.PUSH_VAPID_PRIVATE_KEY, subject: c.PUSH_SUBJECT ?? c.APP_URL ?? 'mailto:admin@example.com' } : null,
  };
  // Audit AUD-DEF-007: an installation is production-like when NODE_ENV or the environment it calls itself (ERP_ENVIRONMENT) is staging
  // or production, so NODE_ENV=test with ERP_ENVIRONMENT=production does not slip past the checks below.
  const prodLike = [nodeEnv, config.environment].some((e) => e === 'production' || e === 'staging');
  const where = ['production', 'staging'].includes(nodeEnv) ? `when NODE_ENV=${nodeEnv}` : `when ERP_ENVIRONMENT=${config.environment}`;
  if (config.demoSeed && prodLike) {
    problems.push(
      `ERP_DEMO_SEED=true is not allowed ${where}: demo data must never be loaded into staging or production. Set ERP_DEMO_SEED=false.`,
    );
  }
  // part 30.04 BR-01: a sandbox never runs on production data: not in production, and only on a database of its own named as one
  if (config.sandbox && (nodeEnv === 'production' || config.environment === 'production')) problems.push(`ERP_SANDBOX=true is not allowed ${nodeEnv === 'production' ? 'when NODE_ENV=production' : 'when ERP_ENVIRONMENT=production'}: the sandbox runs on its own installation with synthetic data.`);
  if (config.sandbox && config.databasePath !== ':memory:' && !/sandbox/i.test(config.databasePath)) problems.push(`ERP_SANDBOX=true needs a database of its own whose file name says so (for example data/sandbox.sqlite); DATABASE_PATH is ${config.databasePath}.`);
  if (config.authMode === 'dev-headers' && prodLike) {
    problems.push(
      `AUTH_MODE=dev-headers is not allowed ${where} (NODE_ENV=${nodeEnv}, ERP_ENVIRONMENT=${config.environment}): it trusts client-supplied identity headers. Set AUTH_MODE=iam.`,
    );
  }
  if (config.authMode === 'iam' && !config.authSecret && prodLike) {
    problems.push(`AUTH_SECRET is required when AUTH_MODE=iam ${where}: it signs the sign-in tokens and must be the same on every instance (at least 32 characters).`);
  }
  if (prodLike && !config.fileUrlSecret) {
    problems.push(`FILE_URL_SECRET is required ${where}: it signs the short-lived download links and must be the same on every instance (at least 32 characters).`);
  }
  if (prodLike && !config.vaultKey) {
    problems.push(`VAULT_KEY is required ${where}: it encrypts the credentials of external connectors and must be the same on every instance (at least 32 characters). Losing it makes the stored credentials unreadable.`);
  }
  // PACK-57 (D-031): staging and production never accept uploads without a real anti-virus; the readiness check fails while clamd does not answer
  if (prodLike && !config.clamav) {
    problems.push(`CLAMAV_HOST is required ${where}: uploads are scanned by ClamAV (clamd), and without it every file stays unavailable. Run the clamav service (docker-compose.yml) and set CLAMAV_HOST and CLAMAV_PORT.`);
  }
  if (config.storage.driver === 's3') {
    const s3 = config.storage.s3;
    if (!s3.bucket) problems.push('S3_BUCKET is required when STORAGE_DRIVER=s3.');
    if (!s3.accessKeyId || !s3.secretAccessKey) problems.push('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3 (from the vault, never a file).');
    if (prodLike && s3.sse === 'none') problems.push(`S3_SSE=none is not allowed ${where}: stored files must be encrypted at rest (AES256 or aws:kms).`);
    if (s3.sse !== 'aws:kms' && s3.kmsKeyId) problems.push('S3_SSE_KMS_KEY_ID is only used with S3_SSE=aws:kms.');
    if (s3.multipartThreshold < s3.partSize) problems.push('S3_MULTIPART_THRESHOLD_MB must be at least S3_PART_SIZE_MB.');
    if (prodLike && s3.endpoint && !s3.endpoint.startsWith('https://')) problems.push(`S3_ENDPOINT must use https ${where}.`);
  }
  if (config.storage.delivery === 'redirect' && config.storage.driver !== 's3') problems.push('FILE_DELIVERY=redirect needs STORAGE_DRIVER=s3: only a bucket can issue presigned links.');
  if (Boolean(c.ANDROID_APP_PACKAGE) !== Boolean(c.ANDROID_APP_CERT_SHA256)) {
    problems.push('ANDROID_APP_PACKAGE and ANDROID_APP_CERT_SHA256 must be set together (the Android app and the certificates that sign it).');
  }
  if (Boolean(c.PUSH_VAPID_PUBLIC_KEY) !== Boolean(c.PUSH_VAPID_PRIVATE_KEY)) {
    problems.push('PUSH_VAPID_PUBLIC_KEY and PUSH_VAPID_PRIVATE_KEY must be set together.');
  }
  if (config.dbEngine === 'postgres') {
    problems.push(`DB_ENGINE=postgres is not available yet: only the holidays module runs on the async data access layer, the rest of the application still reads and writes SQLite directly (ADR-809, scripts/db_inventory.mjs). Set DB_ENGINE=sqlite.${config.databaseUrl ? '' : ' It would also need DATABASE_URL.'}`);
  }
  if (config.databasePath === ':memory:' && nodeEnv !== 'test') {
    problems.push('DATABASE_PATH=:memory: is only allowed when NODE_ENV=test.');
  }
  if (problems.length) throw new ConfigError(problems);
  return Object.freeze(config);
}

export { ENVIRONMENTS };
