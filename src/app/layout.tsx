import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { cn } from '@/lib/utils';
import { FirebaseClientProvider } from '@/firebase/client-provider'; 
import { OfficialModeProvider } from '@/context/official-mode-context';
import { AppHeader } from '@/components/app-header';
import { SiteFeedbackWidget } from '@/components/site-feedback-widget';

const inter = Inter({ 
  subsets: ['latin'], 
  variable: '--font-sans',
  display: 'swap',
  preload: true,
});

export const metadata: Metadata = {
  title: 'Soirée des Sprints - Compétition de Natation',
  description: 'Gérez votre compétition de natation facilement, des inscriptions au classement final.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://www.googleapis.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://www.googleapis.com" />
        <link rel="preconnect" href="https://apis.google.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://apis.google.com" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
      </head>
      <body
        className={cn(
          'min-h-screen bg-background font-sans antialiased',
          inter.variable
        )}
      >
        <FirebaseClientProvider>
          <OfficialModeProvider>
            <div className="min-h-screen flex flex-col">
              <AppHeader />
              <main className="flex-grow">
                {children}
              </main>
              <footer className="bg-slate-800 text-slate-300 py-4">
                <div className="container mx-auto text-center text-sm">
                    <p>&copy; {new Date().getFullYear()} Soirée des Sprints. Tous droits réservés.</p>
                </div>
              </footer>
              <SiteFeedbackWidget />
            </div>
          </OfficialModeProvider>
        </FirebaseClientProvider>
      </body>
    </html>
  );
}
