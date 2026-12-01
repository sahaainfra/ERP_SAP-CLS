import { createLocalStorage } from './storage.js';
import { createS3Storage } from './s3.js';

/**
 * PACK-57 (ADR-811): the storage adapter an installation is configured with. `localRoot` is the folder of the local adapter
 * (STORAGE_PATH/files); with STORAGE_DRIVER=s3 the objects go to the bucket under the same keys, so the database does not change when
 * the files are migrated (scripts/storage_migrate.mjs). Temporary upload files always stay on the local disk.
 */
export function createStorage(config, { localRoot }) {
  if (config?.storage?.driver === 's3') return createS3Storage(config.storage.s3);
  return createLocalStorage({ root: localRoot });
}
