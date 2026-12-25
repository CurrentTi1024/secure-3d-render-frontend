/** Bounded client-side frame lane: one request in flight, one replaceable pending frame.
 * Aborting a fetch cannot guarantee synchronous CPU rendering has stopped. Keep
 * an already dispatched request alive until it settles; superseded frames are
 * ignored by their caller. Only editor unmount aborts active transport.
 */
type FrameWork = (signal: AbortSignal) => Promise<void>;

export class LatestFrameQueue {
  private active?: AbortController;
  private pending?: FrameWork;
  private idleWaiters = new Set<() => void>();

  /** A foreground action may wait for the actual native work to settle.
   * Dropping pending stale work is not equivalent to aborting active CPU work. */
  whenIdle(): Promise<void> {
    if (!this.active && !this.pending) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.add(resolve));
  }

  enqueue(work: FrameWork) {
    this.pending = work;
    this.pump();
  }

  clearPending() {
    this.pending = undefined;
    this.pump();
  }

  dispose() {
    this.clearPending();
    this.active?.abort();
  }

  private pump() {
    if (this.active) return;
    if (!this.pending) {
      this.idleWaiters.forEach((resolve) => resolve());
      this.idleWaiters.clear();
      return;
    }
    const work = this.pending;
    this.pending = undefined;
    const controller = new AbortController();
    this.active = controller;
    void Promise.resolve()
      .then(() => work(controller.signal))
      // Work owns user-visible error handling. A rejected task must not stall the lane.
      .catch(() => undefined)
      .finally(() => {
        this.active = undefined;
        this.pump();
      });
  }
}
