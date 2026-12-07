'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocationContext } from "@/components/features/permissions-manager";
import { Settings, Languages, MapPin } from "lucide-react";
import { languages } from "@/lib/languages";
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useFarmer } from '@/hooks/use-farmer';
import { useUser, useFirestore } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Button } from "@/components/ui/button";

export function SettingsDialog() {
  const { profile } = useFarmer();
  const { user } = useUser(); const firestore = useFirestore(); const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const currentUid = useRef(user?.uid); currentUid.current = user?.uid;
  useEffect(() => { setName(profile?.name ?? ''); }, [profile?.name, user?.uid]);
  useEffect(() => { setSaving(false); }, [user?.uid]);
  const { 
    t, 
    language, 
    setLanguage,
    requestLocation,
  } = useLocationContext();

  const saveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || saving) return;
    const uid = user.uid;
    setSaving(true);
    try {
      await setDoc(doc(firestore, 'farmers', uid), { name: name.trim(), nameConfirmedBy: uid }, { merge: true });
      if (currentUid.current === uid) {
        setName(name.trim());
        setOpen(false);
        toast({ title: t('Confirmed farm details saved.') });
      }
    } catch {
      if (currentUid.current === uid) toast({ variant: 'destructive', title: t('Error'), description: t('Your farm information was not saved. Check your connection and try again.') });
    } finally {
      if (currentUid.current === uid) setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="settings-trigger" variant="ghost" className="w-full justify-start gap-2">
          <Settings className="h-5 w-5" />
          <span>{t('Settings')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t('Settings')}</DialogTitle>
          <DialogDescription>
            {t('Manage your app preferences and regional settings.')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 py-4">
          <form className="space-y-2" onSubmit={saveName} aria-busy={saving}>
            <Label htmlFor="saved-farmer-name">{t('Full Name')}</Label>
            <Input
              id="saved-farmer-name"
              value={name}
              autoComplete="nickname"
              disabled={saving || !user}
              onChange={event => setName(event.target.value)}
            />
            <Button type="submit" disabled={saving || !user}>
              {saving && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
              {t('Save name')}
            </Button>
          </form>
          <div className="flex items-center justify-between space-x-2">
            <div className="flex flex-col space-y-1">
              <Label className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                {t('Location for local forecast')}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t('Location can suggest a language but never changes your saved choice.')}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={requestLocation}>{t("Enable")}</Button>
          </div>
          
          <div className="flex flex-col space-y-2">
            <Label className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-primary" />
              {t('Manual Language Selection')}
            </Label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger data-testid="app-language-select" className="w-full">
                <SelectValue placeholder={t('Select Language')} />
              </SelectTrigger>
              <SelectContent>
                {languages.map((lang) => (
                  <SelectItem key={lang.code} value={lang.code}>
                    {lang.nativeName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
