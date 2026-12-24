import { isOnboardingDismissed, dismissOnboarding, resetOnboarding } from './onboarding';

describe('onboarding dismissal (localStorage)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('is not dismissed by default', () => {
    expect(isOnboardingDismissed()).toBe(false);
  });

  it('persists dismissal across calls', () => {
    dismissOnboarding();
    expect(isOnboardingDismissed()).toBe(true);
  });

  it('resetOnboarding clears a previous dismissal', () => {
    dismissOnboarding();
    resetOnboarding();
    expect(isOnboardingDismissed()).toBe(false);
  });

  it('treats a getItem failure as "not dismissed" (shows the checklist rather than hiding it forever on a storage glitch)', () => {
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(isOnboardingDismissed()).toBe(false);
    spy.mockRestore();
  });

  it('does not throw when localStorage.setItem is unavailable', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(() => dismissOnboarding()).not.toThrow();
    spy.mockRestore();
  });
});
