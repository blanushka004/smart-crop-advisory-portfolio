import { errorEmitter } from './error-emitter';
import { FirestorePermissionError } from './errors';

/** Route expected session denials to the single existing cloud-access alert. */
export function isSessionPermissionError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'permission-denied');
}

export function reportSessionPermissionError(error: unknown, farmerId: string): boolean {
  if (!isSessionPermissionError(error)) return false;
  errorEmitter.emit('permission-error', new FirestorePermissionError({
    path: `farmers/${farmerId}/crop_sessions`, operation: 'write',
  }));
  return true;
}
