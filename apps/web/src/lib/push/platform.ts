/**
 * Platform detection helpers for Web Push.
 *
 * iOS Web Push has special requirements: iOS 16.4+ AND the PWA must be
 * installed (running in standalone display mode) before subscribing.
 */

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function isAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/.test(navigator.userAgent);
}

export function getIOSVersion(): { major: number; minor: number } | null {
  if (typeof navigator === 'undefined') return null;
  const match = navigator.userAgent.match(/OS (\d+)_(\d+)/);
  if (!match) return null;
  return { major: parseInt(match[1]!, 10), minor: parseInt(match[2]!, 10) };
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  // iOS uses navigator.standalone (legacy); other platforms use display-mode media query.
  const nav = navigator as Navigator & { standalone?: boolean };
  if (typeof nav.standalone === 'boolean') return nav.standalone;
  return window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * Returns true when Web Push can actually work on this device, given platform quirks:
 * - All platforms: SW + PushManager + Notification APIs must exist.
 * - iOS: requires iOS 16.4+ AND standalone mode (Safari tab subs silently fail).
 */
export function isPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return false;
  }
  if (isIOS()) {
    const v = getIOSVersion();
    if (!v || v.major < 16 || (v.major === 16 && v.minor < 4)) return false;
    if (!isStandalone()) return false;
  }
  return true;
}
