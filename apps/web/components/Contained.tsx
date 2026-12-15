"use client";
import { Component, type ReactNode } from "react";

// Keeps one broken part from taking down the whole app. The part shows its
// fallback, or nothing, and the rest of the screen stays usable.
export class Contained extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(error);
  }
  render() {
    return this.state.failed
      ? (this.props.fallback ?? null)
      : this.props.children;
  }
}
