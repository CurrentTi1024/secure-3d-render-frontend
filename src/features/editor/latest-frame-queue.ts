/** Bounded client-side frame lane: one request in flight, one replaceable pending frame.
 * Aborting a fetch cannot guarantee synchronous CPU rendering has stopped. Keep
 * an already dispatched request alive until it settles; superseded frames are
 * ignored by their caller. Only editor unmount aborts active transport.
 */
type FrameWork = (signal: AbortSignal) => Promise<void>;

export class LatestFrameQueue {
  private active?: AbortController;
  private pending?: FrameWork;

  enqueue(work: FrameWork) {
    this.pending = work;
    this.pump();
  }

  clearPending() {
    this.pending = undefined;
  }

  dispose() {
    this.clearPending();
    this.active?.abort();
  }

  private pump() {
    if (this.active || !this.pending) return;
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
