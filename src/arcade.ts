// The arcade that shows this game may put an object on the page and count what a player does. The game
// only tells it what happened. Everywhere else the object is missing and nothing changes.
declare global {
  interface Window {
    PlayToEarn?: { start(): void; coin(): void; task(): void; end(): void };
  }
}

let open = false;

/** Keeps the calls in order: every round gets one start and one end, and nothing counts in between rounds. */
export const arcade = {
  start() {
    this.end();
    open = true;
    window.PlayToEarn?.start();
  },
  coin() {
    if (open) window.PlayToEarn?.coin();
  },
  task() {
    if (open) window.PlayToEarn?.task();
  },
  end() {
    if (!open) return;
    open = false;
    window.PlayToEarn?.end();
  },
};
