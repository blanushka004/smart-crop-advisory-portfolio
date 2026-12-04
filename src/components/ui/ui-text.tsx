'use client';
import { useLocationContext } from '@/components/features/permissions-manager';
export function UiText({ text }: { text: string }) { const { t } = useLocationContext(); return <>{t(text)}</>; }
