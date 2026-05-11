import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isPushSupported, isIOS, isStandalone, getIOSVersion } from '@/lib/push/platform';
import { subscribeToPush, getStoredSubscriptionId } from '@/lib/push/subscription';

const PROMPT_STORAGE_KEY = 'pushPromptState'; // 'asked' | 'granted' | 'denied' | absent
const IOS_HINT_KEY = 'iosInstallHintDismissed';
const SHOW_DELAY_MS = 10_000;

export function PushPermissionPrompt() {
  const [show, setShow] = useState<'push' | 'ios-hint' | null>(null);

  useEffect(() => {
    // iOS Safari, not yet installed → show install hint instead of push prompt.
    if (isIOS() && !isStandalone()) {
      const v = getIOSVersion();
      // Only encourage install on iOS 16.4+ (older versions can't push anyway).
      if (v && (v.major > 16 || (v.major === 16 && v.minor >= 4))) {
        if (!localStorage.getItem(IOS_HINT_KEY)) {
          const t = setTimeout(() => setShow('ios-hint'), SHOW_DELAY_MS);
          return () => clearTimeout(t);
        }
      }
      return;
    }

    if (!isPushSupported()) return;
    if (Notification.permission === 'denied') return;
    if (Notification.permission === 'granted' && getStoredSubscriptionId()) return;
    if (localStorage.getItem(PROMPT_STORAGE_KEY)) return;

    const t = setTimeout(() => setShow('push'), SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  if (show === 'ios-hint') return <IOSInstallHint onDismiss={() => setShow(null)} />;

  return <PushPrompt onDone={() => setShow(null)} />;
}

function PushPrompt({ onDone }: { onDone: () => void }) {
  const onAccept = async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        await subscribeToPush();
        localStorage.setItem(PROMPT_STORAGE_KEY, 'granted');
      } else {
        localStorage.setItem(PROMPT_STORAGE_KEY, 'denied');
      }
    } catch (e) {
      console.error('subscribe failed', e);
    } finally {
      onDone();
    }
  };

  const onDismiss = () => {
    localStorage.setItem(PROMPT_STORAGE_KEY, 'asked');
    onDone();
  };

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg safe-bottom"
      role="dialog"
    >
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">Bật thông báo đẩy?</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nhận thông báo về lead mới ngay cả khi đóng app.
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => void onAccept()}>
          Bật
        </Button>
        <Button size="sm" variant="outline" onClick={onDismiss}>
          Để sau
        </Button>
      </div>
    </div>
  );
}

function IOSInstallHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg safe-bottom"
      role="dialog"
    >
      <p className="text-sm font-medium">Cài app vào màn hình chính</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Trên Safari, bấm nút <strong>Share</strong> (mũi tên hướng lên) ở thanh dưới, rồi chọn{' '}
        <strong>"Add to Home Screen"</strong>. Sau khi cài xong, mở lại app từ màn hình chính để
        bật thông báo.
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={() => {
          localStorage.setItem(IOS_HINT_KEY, '1');
          onDismiss();
        }}
      >
        Đã hiểu
      </Button>
    </div>
  );
}
