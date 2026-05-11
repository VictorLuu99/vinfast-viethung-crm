import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';

export function UpdateAvailableToast() {
  const [dismissed, setDismissed] = useState(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('SW registration failed', error);
    },
  });

  if (!needRefresh || dismissed) return null;

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg safe-bottom"
      role="alert"
    >
      <p className="text-sm font-medium">Có bản mới của ứng dụng</p>
      <p className="mt-1 text-xs text-muted-foreground">Tải lại để dùng phiên bản mới nhất.</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => void updateServiceWorker(true)}>
          Tải lại
        </Button>
        <Button size="sm" variant="outline" onClick={() => setDismissed(true)}>
          Để sau
        </Button>
      </div>
    </div>
  );
}
