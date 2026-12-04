
import type {Metadata} from 'next';
import './globals.css';
import { SidebarProvider, Sidebar, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { MainSidebar } from '@/components/layout/main-sidebar';
import { Toaster } from '@/components/ui/toaster';
import { FirebaseClientProvider } from '@/firebase';
import { PermissionsManager } from '@/components/features/permissions-manager';
import { PerformanceReporter } from '@/components/performance-reporter';

export const metadata: Metadata = {
  title: 'Smart Crop Advisory',
  description: 'AI-Powered Agricultural Advisory for Farmers',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=PT+Sans:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet" />
      </head>
      <body className="font-body antialiased">
        <PerformanceReporter />
        <FirebaseClientProvider>
          <PermissionsManager>
            <SidebarProvider>
                <Sidebar>
                    <MainSidebar />
                </Sidebar>
                <SidebarInset className="min-w-0 overflow-x-hidden pt-14 md:pt-0">
                    <SidebarTrigger data-testid="mobile-navigation-toggle" className="fixed left-3 top-3 z-40 h-10 w-10 bg-card shadow-md md:hidden" />
                    {children}
                </SidebarInset>
            </SidebarProvider>
            <Toaster />
          </PermissionsManager>
        </FirebaseClientProvider>
      </body>
    </html>
  );
}
