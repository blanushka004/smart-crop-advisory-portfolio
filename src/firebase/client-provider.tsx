'use client';

import React, { useMemo, type ReactNode } from 'react';
import { FirebaseProvider } from '@/firebase/provider';
import { initializeFirebase } from '@/firebase';

interface FirebaseClientProviderProps {
  children: ReactNode;
}

export function FirebaseClientProvider({ children }: FirebaseClientProviderProps) {
  const firebaseServices = useMemo(() => {
    // Initialize Firebase on the client side, once per component mount.
    try { return { services: initializeFirebase(), error: null }; } catch { return { services: null, error: 'The app could not start. Please try again later.' }; }
  }, []); // Empty dependency array ensures this runs only once on mount

  if (!firebaseServices.services) return <div role="alert" className="p-8">{firebaseServices.error}</div>;
  return (
    <FirebaseProvider
      firebaseApp={firebaseServices.services.firebaseApp}
      auth={firebaseServices.services.auth}
      firestore={firebaseServices.services.firestore}
    >
      {children}
    </FirebaseProvider>
  );
}
