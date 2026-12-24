"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

export interface SessionExpiryWatcherProps {
  /** Seconds of inactivity before sign-out (doc 08 default: 1800). */
  idleTimeoutSeconds: number;
  /** Seconds before the timeout that the warning dialog appears (default: 120). */
  warningSeconds: number;
  /**
   * The host's BFF heartbeat route. Called two ways:
   *   - `{ activity: true }` on genuine user interaction (and "Stay signed
   *     in") — the BFF slides its server-side activity cookie.
   *   - `{ activity: false }` on the periodic background poll and the
   *     pre-expiry reconciliation check — resolves permission drift and
   *     reports current validity WITHOUT sliding the idle clock. A tab left
   *     open with no real interaction must still time out; only genuine
   *     activity (in this tab or another) may extend it.
   * Returns `false` when the session is no longer valid.
   */
  onHeartbeat: (opts: { activity: boolean }) => Promise<boolean>;
  /** Called once the idle timeout is reached with no activity anywhere. */
  onExpire: () => void;
  /** How often to poll for permission drift while active, in ms (default 45s). */
  heartbeatIntervalMs?: number;
}

const ACTIVITY_EVENTS = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;
/** Local activity resets the idle clock at most this often, to avoid flooding the heartbeat. */
const ACTIVITY_THROTTLE_MS = 15_000;
const TICK_MS = 5_000;

/**
 * Headless idle-timeout watcher + "stay signed in" warning dialog (doc 08).
 * The server is the source of truth for session validity via the shared
 * activity cookie — cross-tab freshness comes from that cookie, not from any
 * single tab's timer. Before a tab locally decides to sign out, it reconciles
 * with the server first: another tab's genuine activity (or this tab's own
 * recent interaction) may have already slid the window.
 */
export function SessionExpiryWatcher({
  idleTimeoutSeconds,
  warningSeconds,
  onHeartbeat,
  onExpire,
  heartbeatIntervalMs = 45_000,
}: SessionExpiryWatcherProps): React.ReactElement {
  const [warning, setWarning] = React.useState(false);
  const [secondsLeft, setSecondsLeft] = React.useState(warningSeconds);
  const lastActivityRef = React.useRef(Date.now());
  const lastHeartbeatRef = React.useRef(0);
  const reconcilingRef = React.useRef(false);

  const pingActivity = React.useCallback(async () => {
    lastHeartbeatRef.current = Date.now();
    try {
      await onHeartbeat({ activity: true });
    } catch {
      // Network hiccup: the idle-timeout tick below is the safety net —
      // it reconciles with the server again before giving up.
    }
  }, [onHeartbeat]);

  const recordActivity = React.useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    if (warning) {
      setWarning(false);
      void pingActivity();
      return;
    }
    if (now - lastHeartbeatRef.current > ACTIVITY_THROTTLE_MS) {
      void pingActivity();
    }
  }, [pingActivity, warning]);

  React.useEffect(() => {
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, recordActivity, { passive: true });
    }
    return () => {
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, recordActivity);
      }
    };
  }, [recordActivity]);

  // Background poll so permission-drift resolves within about a minute even
  // when the user is reading without moving the mouse. Explicitly NOT
  // activity — must not slide the idle-timeout clock, or a tab could stay
  // "active" forever just by having this component mounted.
  React.useEffect(() => {
    const id = window.setInterval(() => {
      if (!warning && document.visibilityState === "visible") {
        void onHeartbeat({ activity: false }).catch(() => undefined);
      }
    }, heartbeatIntervalMs);
    return () => window.clearInterval(id);
  }, [onHeartbeat, heartbeatIntervalMs, warning]);

  React.useEffect(() => {
    const id = window.setInterval(async () => {
      if (reconcilingRef.current) return;
      const idleMs = Date.now() - lastActivityRef.current;
      const idleSeconds = idleMs / 1000;
      const remaining = idleTimeoutSeconds - idleSeconds;

      if (remaining <= 0) {
        // This tab's local clock says time's up, but another tab (or a
        // heartbeat this tab already sent) may have kept the server-side
        // window fresh — reconcile before signing out.
        reconcilingRef.current = true;
        let alive = false;
        try {
          alive = await onHeartbeat({ activity: false });
        } catch {
          alive = false;
        }
        reconcilingRef.current = false;
        if (alive) {
          lastActivityRef.current = Date.now();
          setWarning(false);
          return;
        }
        window.clearInterval(id);
        onExpire();
        return;
      }
      if (remaining <= warningSeconds) {
        setWarning(true);
        setSecondsLeft(Math.max(0, Math.round(remaining)));
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [idleTimeoutSeconds, warningSeconds, onExpire, onHeartbeat]);

  const staySignedIn = React.useCallback(() => {
    recordActivity();
  }, [recordActivity]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;

  return (
    <Dialog open={warning} onOpenChange={(open) => !open && staySignedIn()}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <div className="mb-1 flex size-9 items-center justify-center rounded-full bg-warning/10 text-warning">
            <Clock className="size-4" aria-hidden="true" />
          </div>
          <DialogTitle>Still there?</DialogTitle>
          <DialogDescription>
            You&apos;ll be signed out in{" "}
            <span className="font-medium tabular-nums text-foreground">
              {minutes > 0 ? `${minutes}m ` : ""}
              {seconds}s
            </span>{" "}
            due to inactivity.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={staySignedIn} className="w-full sm:w-auto">
            Stay signed in
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
