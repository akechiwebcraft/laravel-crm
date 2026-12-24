/**
 * First-run onboarding checklist persistence (doc 07 FR5, ported verbatim
 * from apps/portal/src/lib/onboarding.ts). Client-only, localStorage-backed
 * — shown once after signup, resumable later. No server round-trip needed
 * for a purely cosmetic dismiss state.
 */
const STORAGE_KEY = 'rc.onboarding.dismissed';

export function isOnboardingDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissOnboarding(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Storage unavailable (private browsing, etc.) — dismissal just won't persist.
  }
}

export function resetOnboarding(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // No-op.
  }
}
