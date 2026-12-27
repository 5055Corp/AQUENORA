// The AQUENORA iPhone app (Capacitor, see capacitor.config.ts) runs this same seller app.
// Everything here is a no-op in a normal browser.
import { reportError } from './errorAlerts';
import { Capacitor } from '@capacitor/core';
import { InAppReview } from '@capacitor-community/in-app-review';
import { PushNotifications } from '@capacitor/push-notifications';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Share } from '@capacitor/share';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

/** True inside the iPhone app. */
export const IOS_APP = Capacitor.getPlatform() === 'ios';

/**
 * Pro is bought on the website only (App Store rule 3.1.1: digital upgrades bought inside an
 * iPhone app must use Apple's in-app purchase). So the app never offers or links to an upgrade;
 * sellers who already have Pro keep all of it.
 */
export const SELL_PRO_HERE = !IOS_APP;

/** Opens the iPhone share sheet (WhatsApp, Instagram, Messages, Copy…). */
export async function shareStore(url: string, shopName: string): Promise<void> {
  await Share.share({ title: shopName, text: `Visit my shop: ${url}`, url, dialogTitle: 'Share your store' });
}

/** Shares a link: the iPhone share sheet, the browser's share sheet, or throws so the caller can copy it. */
export async function shareLink(url: string, text: string): Promise<void> {
  if (IOS_APP) {
    await Share.share({ text, url, dialogTitle: 'Share' });
    return;
  }
  if (!navigator.share) throw new Error('no share');
  try {
    await navigator.share({ text, url });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    throw e;
  }
}

/**
 * Whether this device can hand a picture to the share sheet. In the iPhone app that needs the
 * Filesystem plugin, which only exists from version 1.4 (a live update can't add it), so older
 * installs hide "Make a post" instead of showing a button that can't work.
 */
export function canSharePictures(): boolean {
  if (IOS_APP) return Capacitor.isPluginAvailable('Filesystem');
  return true;
}

/**
 * Shares a picture (WhatsApp Status, Instagram, Save image...). Returns 'shared', 'cancelled', or
 * 'downloaded' when the browser can't share files and the picture was downloaded instead.
 */
export async function sharePicture(picture: Blob, fileName: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  if (IOS_APP) {
    const data = await blobToBase64(picture);
    const { uri } = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
    try {
      await Share.share({ files: [uri], dialogTitle: 'Share your post' });
      return 'shared';
    } catch (e) {
      if (/cancel/i.test(e instanceof Error ? e.message : String(e))) return 'cancelled';
      throw e;
    }
  }
  const file = new File([picture], fileName, { type: picture.type || 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      // Text is left out: Instagram drops it and some apps then refuse the picture. The caption is copied instead.
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  const url = URL.createObjectURL(picture);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).replace(/^data:[^,]*,/, ''));
    fr.onerror = () => reject(new Error('Could not read the picture.'));
    fr.readAsDataURL(blob);
  });
}

/** Dark status-bar text on the app's light pages; hide the launch screen once the app has drawn. */
export function startNative(): void {
  if (!IOS_APP) return;
  checkLiveUpdate();
  document.documentElement.classList.add('ios-app');
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  requestAnimationFrame(() => SplashScreen.hide().catch(() => {}));
}

/**
 * After a seller's 3rd paid order, asks once for an App Store rating with Apple's own box
 * (Apple decides whether to show it, at most 3 times a year).
 */
export function maybeAskForRating(paidOrders: number): void {
  if (!IOS_APP || paidOrders < 3) return;
  try {
    if (localStorage.getItem('aq-rating-asked')) return;
    localStorage.setItem('aq-rating-asked', new Date().toISOString());
  } catch {
    return;
  }
  // A moment after the store opens, so it doesn't cover the screen straight away.
  setTimeout(() => InAppReview.requestReview().catch(() => {}), 4000);
}

// ---------------- push notifications (sellers: new orders, problems, verification) ----------------

let pushToken = '';

/**
 * Asks once for permission to send notifications, then gives the backend this iPhone's token
 * (save). Tapping a notification calls openTab with the tab it's about ("orders"...).
 */
export async function startPush(save: (token: string) => Promise<unknown>, openTab: (tab: string, product?: string) => void): Promise<void> {
  if (!IOS_APP) return;
  try {
    await PushNotifications.removeAllListeners();
    await PushNotifications.addListener('registration', t => { pushToken = t.value; save(t.value).catch(() => {}); });
    await PushNotifications.addListener('pushNotificationActionPerformed', a => {
      const data = a.notification.data as { tab?: string; product?: string } | undefined;
      if (data?.tab) openTab(data.tab, typeof data.product === 'string' ? data.product : undefined);
    });
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
    if (perm.receive === 'granted') await PushNotifications.register();
  } catch {
    // Notifications are a nice extra: the app works without them.
  }
}

/** On log-out: this iPhone stops getting the store's notifications. */
export async function stopPush(forget: (token: string) => Promise<unknown>): Promise<void> {
  if (!IOS_APP || !pushToken) return;
  await forget(pushToken).catch(() => {});
  pushToken = '';
}

// ---------------- live updates (new screens without an App Store update) ----------------

const SITE = 'https://app.aquenora.com';
const versionNumber = (v: string) => v.split('.').map(n => Number(n) || 0).reduce((a, n, i) => a + n * 1000 ** (2 - i), 0);

/**
 * Tells the updater this version started fine (otherwise it rolls back by itself), then checks
 * app.aquenora.com for a newer build. A newer one downloads quietly and opens the next time the app
 * is reopened. Builds that need a newer App Store version are skipped.
 */
export async function checkLiveUpdate(): Promise<void> {
  if (!IOS_APP) return;
  try {
    await CapacitorUpdater.notifyAppReady();
    const res = await fetch(`${SITE}/live/manifest.json`, { cache: 'no-store' });
    if (!res.ok) return;
    const m = await res.json() as { version?: string; url?: string; checksum?: string; min_native?: string };
    if (!m.version || !m.url || !m.checksum || !/^\d+$/.test(m.version) || m.version <= __BUILD_ID__) return;
    const { version: native } = await CapacitorUpdater.getBuiltinVersion();
    if (m.min_native && versionNumber(native) < versionNumber(m.min_native)) return;
    // The updater refuses a download without the bundle's SHA-256 checksum.
    const bundle = await CapacitorUpdater.download({ url: new URL(m.url, SITE).toString(), version: m.version, checksum: m.checksum });
    await CapacitorUpdater.next({ id: bundle.id });
  } catch (e) {
    // No connection or a failed download: try again next time (and tell us, so a broken update can't hide).
    console.warn('Live update failed', e);
    reportError(e, 'live-update');
  }
}
