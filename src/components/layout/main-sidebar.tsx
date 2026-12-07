
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarContent,
} from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard,
  Bot,
  Sprout,
  CloudSun,
  ScanSearch,
  Tractor,
  CircleDollarSign
} from 'lucide-react';
import { useLocationContext } from '@/components/features/permissions-manager';
import { SettingsDialog } from '@/components/features/settings-dialog';

export function MainSidebar() {
  const pathname = usePathname();
  const { t } = useLocationContext();

  const agriItems = [
    { href: '/chat', label: t('AI Companion'), icon: Bot },
    { href: '/pest-diagnosis', label: t('Crop Diagnosis'), icon: ScanSearch },
    { href: '/soil-health', label: t('Soil Health'), icon: Sprout },
    { href: '/weather', label: t('Weather Station'), icon: CloudSun },
  ];

  const businessItems = [
    { href: '/business', label: t('Farm Business'), icon: CircleDollarSign },
  ];

  return (
    <>
      <SidebarHeader className="p-6">
        <Link href="/" className="flex items-center gap-3 group">
            <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-xl bg-primary text-white hover:bg-primary/90 shadow-lg transition-all group-hover:scale-105">
                <Tractor className="h-6 w-6" />
            </Button>
            <div className="flex flex-col">
                 <h2 className="font-headline text-base font-black text-sidebar-foreground tracking-tight leading-tight">{t("Smart Crop")}</h2>
                 <p className="text-[9px] font-black uppercase tracking-[0.2em] text-sidebar-foreground/50">{t("Advisory")}</p>
            </div>
        </Link>
      </SidebarHeader>
      <Separator className="bg-sidebar-border/30 mx-4" />
      <SidebarContent className="px-3 pt-4">
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/'} tooltip={t('Dashboard')} size="lg" className="rounded-xl h-12">
                <Link href="/">
                  <LayoutDashboard className="h-5 w-5" />
                  <span className="font-black">{t('Dashboard')}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-primary font-black uppercase tracking-widest text-[9px] px-4 py-4">{t('Agriculture Module')}</SidebarGroupLabel>
          <SidebarMenu>
            {agriItems.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={item.label} size="lg" className="rounded-xl h-12">
                  <Link href={item.href} prefetch={false}>
                    <item.icon className="h-5 w-5" />
                    <span className="font-bold">{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-secondary font-black uppercase tracking-widest text-[9px] px-4 py-4">{t('Business Module')}</SidebarGroupLabel>
          <SidebarMenu>
            {businessItems.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={item.label} size="lg" className="rounded-xl h-12">
                  <Link href={item.href} prefetch={false}>
                    <item.icon className="h-5 w-5" />
                    <span className="font-bold">{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <Separator className="bg-sidebar-border/30 mx-4" />
      <SidebarFooter className="p-4 space-y-4">
        <SettingsDialog />
        <div className="flex items-center justify-between px-2">
          <SidebarTrigger className="h-10 w-10 text-sidebar-foreground/70 hover:text-white" />
        </div>
      </SidebarFooter>
    </>
  );
}
