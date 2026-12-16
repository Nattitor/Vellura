import type { KeyboardEvent } from "react";

/** Manual-activation tabs: arrows move focus; Enter/Space activate the button. */
export function getNextTabIndex(key: string, current: number, count: number): number | null {
  if (count < 1 || current < 0 || current >= count) return null;
  switch (key) {
    case "ArrowRight": return (current + 1) % count;
    case "ArrowLeft": return (current - 1 + count) % count;
    case "Home": return 0;
    case "End": return count - 1;
    default: return null;
  }
}

export function handleTabListKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (!(event.target instanceof HTMLElement)) return;
  const list = event.currentTarget;
  if (event.target.closest('[role="tablist"]') !== list) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    .filter((tab) => !tab.disabled && tab.closest('[role="tablist"]') === list);
  const isVertical = list.getAttribute("aria-orientation") === "vertical";
  const key =
    isVertical && event.key === "ArrowDown"
      ? "ArrowRight"
      : isVertical && event.key === "ArrowUp"
        ? "ArrowLeft"
        : event.key;
  const next = getNextTabIndex(key, tabs.indexOf(event.target as HTMLButtonElement), tabs.length);
  if (next === null) return;
  event.preventDefault();
  tabs[next].focus();
}
