import { useEffect, useState } from 'react';
import { OwnerArea } from './Owner';
import { OwnerError, ownerSignIn, ownerToken } from './ownerApi';
import { goToSide } from '../side';

// There is no owner button anywhere. Signing in on the normal login screen with AQUENORA's admin
// email and password opens the owner area; it stays open on this device until "Sign out".

const EVENT = 'aq-owner-changed';

/**
 * 'ok' if this is an AQUENORA admin login (it's then saved on this device), 'no' if it isn't,
 * 'unreachable' if the admin login couldn't be checked at all (no connection, or the server refused this app).
 */
/** 'ok', 'no' (not an admin login), 'unreachable', or the admin sign-in's own error message. */
export async function tryOwnerSignIn(email: string, password: string): Promise<'ok' | 'no' | 'unreachable' | { error: string }> {
  try {
    await ownerSignIn(email, password);
    return 'ok';
  } catch (e) {
    if (e instanceof OwnerError && e.status === 0) return 'unreachable';
    if (e instanceof OwnerError && e.status !== 401) return { error: e.message };
    return 'no';
  }
}

export const openOwnerArea = () => window.dispatchEvent(new Event(EVENT));

/** Shows the owner area over everything while the owner is signed in on this device. */
export function OwnerGate({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(() => !!ownerToken());
  useEffect(() => {
    const update = () => setOn(!!ownerToken());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  // "Shoppers' view": the shopping home exactly as customers see it, with a way back.
  const [peek, setPeek] = useState(false);
  if (!on) return <>{children}</>;
  if (peek) {
    return (
      <>
        {children}
        <button type="button" className="ow-back" onClick={() => setPeek(false)}>♛ Back to owner</button>
      </>
    );
  }
  return <OwnerArea onSignedOut={() => setOn(false)} onShopperView={() => { goToSide('shop'); setPeek(true); }} />;
}
