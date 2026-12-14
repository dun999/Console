import { it, expect, vi } from "vitest";
import { observeCalls, approvalGuard, lockStatus } from "../lib/call-lock";

it("invalidates a pending approval even when the wallet prompt outlives the lock", () => {
  vi.useFakeTimers();
  const host = Object.assign(new EventTarget(), { consoleCallActive: false });
  vi.stubGlobal("window", host);
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("navigator", {});
  const stop = observeCalls(() => {});
  try {
    const check = approvalGuard("Interrupted");
    host.consoleCallActive = true;
    host.dispatchEvent(new Event("console-call-change"));
    expect(() => approvalGuard("Locked")).toThrow("Locked");
    vi.advanceTimersByTime(5000);
    host.dispatchEvent(new Event("console-call-change"));
    expect(lockStatus().seconds).toBe(15);
    host.consoleCallActive = false;
    host.dispatchEvent(new Event("console-call-change"));
    vi.advanceTimersByTime(15000);
    expect(lockStatus()).toEqual({ seconds: 0, source: null });
    expect(check).toThrow("Interrupted");
    expect(approvalGuard("New approval")).not.toThrow();
  } finally {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
