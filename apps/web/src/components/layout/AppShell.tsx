import { useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { PageTransition } from './PageTransition';
import { MissingTelegramBanner } from '@/components/MissingTelegramBanner';
import { InstallPrompt } from '@/components/pwa/InstallPrompt';
import { PushPermissionPrompt } from '@/components/pwa/PushPermissionPrompt';
import { useRouterState } from '@tanstack/react-router';

const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

const sidebarVariants = {
  hidden: { x: '-100%' },
  visible: { x: 0 },
};

const springTransition = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
};

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  return (
    <div className="flex h-[100dvh] flex-col">
      <TopBar onMenuToggle={() => setSidebarOpen((v) => !v)} />
      <MissingTelegramBanner />
      <div className="flex flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden md:block w-60 shrink-0 border-r bg-sidebar">
          <Sidebar onNavigate={() => {}} />
        </aside>

        {/* Mobile sidebar overlay — framer-motion spring */}
        <AnimatePresence>
          {sidebarOpen && (
            <>
              <motion.div
                key="sidebar-overlay"
                initial="hidden"
                animate="visible"
                exit="hidden"
                variants={overlayVariants}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="fixed inset-0 z-40 glass md:hidden"
                onClick={() => setSidebarOpen(false)}
              />
              <motion.aside
                key="sidebar-panel"
                initial="hidden"
                animate="visible"
                exit="hidden"
                variants={sidebarVariants}
                transition={springTransition}
                className="fixed inset-y-0 left-0 z-50 w-72 bg-sidebar shadow-2xl md:hidden"
              >
                <Sidebar onNavigate={() => setSidebarOpen(false)} />
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* Main content area — padded bottom for BottomNav on mobile */}
        <main className="flex-1 overflow-y-auto bg-background py-6 md:py-8 scrollbar-thin safe-left safe-right pb-[calc(env(safe-area-inset-bottom)+5rem)] md:pb-8">
          <div className="mx-auto w-full max-w-6xl px-7 sm:px-8 md:px-10 lg:px-12">
            <AnimatePresence mode="wait">
              <PageTransition key={pathname}>
                {children}
              </PageTransition>
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Bottom navigation — mobile only */}
      <BottomNav onMorePress={() => setSidebarOpen(true)} />

      <InstallPrompt />
      <PushPermissionPrompt />
    </div>
  );
}
