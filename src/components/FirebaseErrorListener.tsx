'use client';

import { useLocationContext } from '@/components/features/permissions-manager';
import { useUser } from '@/firebase';
import { useState, useEffect } from 'react';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

/**
 * An invisible component that listens for globally emitted 'permission-error' events.
 * Expected permission failures are rendered once, never thrown into Next.js.
 */
export function FirebaseErrorListener() {
  const { t } = useLocationContext();
  const { user } = useUser();
  useEffect(() => { setError(null); }, [user?.uid]);
  // Use the specific error type for the state for type safety.
  const [error, setError] = useState<FirestorePermissionError | null>(null);

  useEffect(() => {
    // The callback now expects a strongly-typed error, matching the event payload.
    const handleError = (error: FirestorePermissionError) => {
      // Set error in state to trigger a re-render.
      setError(previous => previous?.request.path.includes('/crop_sessions') && error.request.path.includes('/crop_sessions') ? previous : error);
    };

    // The typed emitter will enforce that the callback for 'permission-error'
    // matches the expected payload type (FirestorePermissionError).
    errorEmitter.on('permission-error', handleError);

    // Unsubscribe on unmount to prevent memory leaks.
    return () => {
      errorEmitter.off('permission-error', handleError);
    };
  }, []);

  if (error) return <div role="alert" className="p-3 bg-destructive/10 text-destructive">{error.request.path.includes('/crop_sessions') ? t('Your crop could not be loaded or saved right now. Your previous crop remains selected. Please try again later.') : t('Your information could not be saved right now. Check your connection and try again.')} <button onClick={() => setError(null)}>{t("Dismiss")}</button></div>;

  // This component renders nothing.
  return null;
}
