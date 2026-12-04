'use client';

import { ChatInterface } from '@/components/features/chat-interface';
import { useLocationContext } from '@/components/features/permissions-manager';

export default function ChatPage() {
  const { t } = useLocationContext();

  return (
    <div className="flex flex-col h-full max-h-[calc(100svh-theme(spacing.20))] md:max-h-[calc(100vh-theme(spacing.4))]">
      <header className="p-4 md:p-6 border-b bg-card">
        <h1 className="font-headline text-2xl font-bold tracking-tight">{t('AI Agri-Advisory')}</h1>
        <p className="text-muted-foreground">{t('Ask me anything about farming, crops, and more.')}</p>
      </header>
      <div className="flex-1 overflow-y-auto">
        <ChatInterface />
      </div>
    </div>
  );
}
