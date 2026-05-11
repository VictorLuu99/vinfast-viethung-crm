import { useState, type ReactNode } from 'react';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { MissingTelegramBanner } from '@/components/MissingTelegramBanner';
import { InstallPrompt } from '@/components/pwa/InstallPrompt';
import { PushPermissionPrompt } from '@/components/pwa/PushPermissionPrompt';

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] flex-col">
      <TopBar onMenuToggle={() => setSidebarOpen((v) => !v)} />
      <MissingTelegramBanner />
      <div className="flex flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden md:block w-60 shrink-0 border-r bg-sidebar">
          <Sidebar onNavigate={() => {}} />
        </aside>

        {/* Mobile sidebar overlay */}
        {sidebarOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/50 md:hidden animate-fade-in"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="fixed inset-y-0 left-0 z-50 w-72 bg-sidebar shadow-xl md:hidden animate-slide-in-left">
              <Sidebar onNavigate={() => setSidebarOpen(false)} />
            </aside>
          </>
        )}

        <main className="flex-1 overflow-y-auto bg-muted/30 p-4 md:p-6 scrollbar-thin safe-bottom safe-left safe-right">
          {children}
        </main>
      </div>
      <InstallPrompt />
      <PushPermissionPrompt />
    </div>
  );
}
