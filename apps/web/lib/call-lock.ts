// Native hosts publish only a boolean. Browser interruptions are a weaker
// signal and must never be described as a confirmed phone call.
declare global {
  interface Window {
    consoleCallActive?: boolean;
  }
  interface Navigator {
    audioSession?: EventTarget & { state: string };
  }
}
const key = "conSOLe.callLockUntil";
const duration = 20_000;
let deadline = 0;
let generation = 0;
let source: "call" | "audio" | null = null;
const listeners = new Set<() => void>();

function readDeadline() {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? Math.min(value, Date.now() + duration) : 0;
  } catch {
    return 0;
  }
}

function signal() {
  if (typeof window.consoleCallActive === "boolean")
    return window.consoleCallActive ? "call" : null;
  return navigator.audioSession?.state === "interrupted" ? "audio" : null;
}

export function lockWallet() {
  deadline = Date.now() + duration;
  generation++;
  try {
    localStorage.setItem(key, String(deadline));
  } catch {
    // Storage can be disabled. Keep the in-memory lock.
  }
  listeners.forEach((notify) => notify());
}

function refresh() {
  const previous = source;
  source = signal();
  if (source && !previous) return lockWallet();
  const saved = readDeadline();
  if (saved > deadline) {
    deadline = saved;
    generation++;
  }
  listeners.forEach((notify) => notify());
}

export function observeCalls(notify: () => void) {
  listeners.add(notify);
  const audio = navigator.audioSession;
  const events = ["console-call-change", "pageshow", "focus", "storage"];
  events.forEach((name) => window.addEventListener(name, refresh));
  document.addEventListener("visibilitychange", refresh);
  audio?.addEventListener("statechange", refresh);
  refresh();
  return () => {
    listeners.delete(notify);
    events.forEach((name) => window.removeEventListener(name, refresh));
    document.removeEventListener("visibilitychange", refresh);
    audio?.removeEventListener("statechange", refresh);
  };
}

export function lockStatus() {
  return {
    source,
    seconds: Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  };
}

// Recheck after every async boundary, even if a long wallet prompt outlives
// the lock. Interrupted approvals must be initiated again by the user.
export function approvalGuard(message: string) {
  const started = generation;
  function check() {
    if (
      started !== generation ||
      signal() ||
      Date.now() < Math.max(deadline, readDeadline())
    )
      throw new Error(message);
  }
  check();
  return check;
}
