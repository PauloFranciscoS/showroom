export type { MediaConfig } from './media-config';
export type {
  ConnectionTestResult,
  ObjectStream,
  PutObjectRequest,
  StorageBackend,
  StoredObject,
} from './storage-backend';
export { createStorageBackend, type StorageDeps } from './storage.factory';
export {
  addConfiguredRoot,
  defaultLocalDir,
  envMediaRoots,
  findFileByLeaf,
  findInRoots,
  publicFilesUrl,
  removeLocalFile,
  resolveFilePath,
  sanitizeRelativeDir,
  splitRelativePath,
} from './filesystem.storage';
export { isObjectNotFoundError } from './storage-validation';
