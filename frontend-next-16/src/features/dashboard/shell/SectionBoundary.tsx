"use client";

/**
 * Error boundary around every dashboard section: one broken widget or a bad
 * response renders "This section couldn't load · Retry" in its place
 * instead of blanking the tab.
 */

import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { card, textLink } from "../shared/ui";

interface Props {
  children: ReactNode;
  /** Names the section in the console report. */
  name?: string;
  className?: string;
}

interface State {
  failed: boolean;
  attempt: number;
}

export default class SectionBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[dashboard] ${this.props.name ?? "section"} failed to render`, error, info.componentStack);
  }

  private retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (this.state.failed) {
      return (
        <div className={`${card} px-4 py-4 sm:px-6 ${this.props.className ?? ""}`}>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
            This section couldn&apos;t load
            <span aria-hidden="true"> · </span>
            <button type="button" onClick={this.retry} className={textLink}>
              Retry
            </button>
          </p>
        </div>
      );
    }
    // a new key remounts the children, so a retry starts from fresh state
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
