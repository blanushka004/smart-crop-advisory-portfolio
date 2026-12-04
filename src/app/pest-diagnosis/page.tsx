'use client';

import { PestDiagnosisForm } from '@/components/features/pest-diagnosis-form';
import { useLocationContext } from '@/components/features/permissions-manager';

export default function PestDiagnosisPage() {
  const { t } = useLocationContext();

  return (
    <div>
      <header className="p-4 md:p-6 border-b bg-card">
        <h1 className="font-headline text-2xl font-bold tracking-tight">{t('Crop Diagnosis')}</h1>
        <p className="text-muted-foreground">{t('Upload an image of an affected plant to diagnose pests and diseases.')}</p>
      </header>
      <div className="p-4 md:p-6">
        <PestDiagnosisForm />
      </div>
    </div>
  );
}
