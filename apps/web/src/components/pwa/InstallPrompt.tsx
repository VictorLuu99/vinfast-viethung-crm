import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isStandalone, isIOS } from '@/lib/push/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STORAGE_KEY = 'installPromptDismissed';

export function InstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // Already installed, or iOS (handled by PushPermissionPrompt's IOSInstallHint).
    if (isStandalone() || isIOS()) return;
    if (localStorage.getItem(STORAGE_KEY)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!event) return null;

  const onInstall = async () => {
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'dismissed') localStorage.setItem(STORAGE_KEY, '1');
    } catch (e) {
      console.error('install prompt failed', e);
    } finally {
      setEvent(null);
    }
  };

  const onDismiss = () => {
    localStorage.setItem(STORAGE_KEY, '1');
    setEvent(null);
  };

  return (
    <div
      className="fixed top-16 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg safe-left safe-right"
      role="dialog"
    >
      <div className="flex items-start gap-3">
        <Download className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">Cài app vào màn hình chính</p>
          <p className="mt-1 text-xs text-muted-foreground">Mở nhanh hơn, dùng full màn hình.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => void onInstall()}>
          Cài đặt
        </Button>
        <Button size="sm" variant="outline" onClick={onDismiss}>
          Bỏ qua
        </Button>
      </div>
    </div>
  );
}
