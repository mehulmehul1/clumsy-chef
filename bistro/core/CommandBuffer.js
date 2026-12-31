// Adapted from Clumsy Chef, src/core/CommandBuffer.ts @ b74d307
class CommandBuffer {
  maxSize;
  defaultWindowSec;
  maxExecutionsPerTick;
  historySize;
  dedupeByKind;
  queue = [];
  history = [];
  historyCursor = 0;
  // Points one past the last active (non-undone) history entry
  clockSec = 0;
  executedCount = 0;
  bufferedHitCount = 0;
  expiredCount = 0;
  constructor(config = {}) {
    this.maxSize = Math.max(1, Math.floor(config.maxSize ?? 2));
    this.defaultWindowSec = Math.max(0.02, config.defaultWindowSec ?? 0.24);
    this.maxExecutionsPerTick = Math.max(1, Math.floor(config.maxExecutionsPerTick ?? 1));
    this.historySize = Math.max(0, Math.floor(config.historySize ?? 64));
    this.dedupeByKind = config.dedupeByKind ?? true;
  }
  /** Current number of commands waiting in the buffer. */
  get size() {
    return this.queue.length;
  }
  /** Total commands executed through this buffer. */
  get totalExecuted() {
    return this.executedCount;
  }
  /** Total commands that waited >= 1 failed frame and later succeeded (saved inputs!). */
  get bufferedHits() {
    return this.bufferedHitCount;
  }
  /** Total commands discarded after timing out. */
  get totalExpired() {
    return this.expiredCount;
  }
  /** Returns the front-most pending command entry without removing it. */
  peek() {
    return this.queue.length > 0 ? this.queue[0] : null;
  }
  /** Returns true if a command with the given kind is currently waiting in the queue. */
  hasPending(kind) {
    return this.queue.some((entry) => entry.command.kind === kind);
  }
  /** Cancels any buffered commands matching the given kind. Returns how many were removed. */
  cancel(kind) {
    let removed = 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].command.kind === kind) {
        this.queue.splice(i, 1);
        removed += 1;
      }
    }
    return removed;
  }
  /**
   * Adds a command to the buffer.
   * If `dedupeByKind` is enabled and an entry with the same `kind` is already queued,
   * replaces it with the fresher command object and resets its window timer.
   */
  enqueue(command, windowSecOverride) {
    const windowSec = Math.max(0.02, windowSecOverride ?? command.windowSec ?? this.defaultWindowSec);
    if (this.dedupeByKind) {
      const existingIdx = this.queue.findIndex((e) => e.command.kind === command.kind);
      if (existingIdx !== -1) {
        this.queue[existingIdx] = {
          command,
          enqueuedAt: this.clockSec,
          remainingSec: windowSec,
          maxWindowSec: windowSec,
          attempts: 0
        };
        return;
      }
    }
    if (this.queue.length >= this.maxSize) {
      this.queue.shift();
    }
    this.queue.push({
      command,
      enqueuedAt: this.clockSec,
      remainingSec: windowSec,
      maxWindowSec: windowSec,
      attempts: 0
    });
  }
  /**
   * Advances buffer timers and executes up to `maxExecutionsPerTick` ready commands.
   *
   * Safe to call even while an actor is frozen in hit-stop: commands whose `canExecute`
   * checks the frozen tag simply wait while their TTL counts down in real time, then fire
   * on the very first unblocked frame.
   *
   * Returns the array of command kinds executed during this tick.
   */
  process(ctx, dt) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.clockSec += safeDt;
    const executedKinds = [];
    if (this.queue.length === 0) return executedKinds;
    let executedThisTick = 0;
    for (let i = 0; i < this.queue.length && executedThisTick < this.maxExecutionsPerTick; ) {
      const entry = this.queue[i];
      entry.attempts += 1;
      if (entry.command.canExecute(ctx)) {
        const ran = entry.command.execute(ctx);
        if (ran) {
          this.queue.splice(i, 1);
          executedThisTick += 1;
          this.executedCount += 1;
          if (entry.attempts > 1) {
            this.bufferedHitCount += 1;
          }
          executedKinds.push(entry.command.kind);
          this.recordHistory(entry);
          continue;
        }
      }
      i += 1;
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const entry = this.queue[i];
      entry.remainingSec -= safeDt;
      if (entry.remainingSec <= 0) {
        this.queue.splice(i, 1);
        this.expiredCount += 1;
        entry.command.onExpire?.(ctx);
      }
    }
    return executedKinds;
  }
  /**
   * Immediately executes a command without waiting for the next tick when allowed,
   * otherwise queues it into the buffer. Great for 0ms responsiveness on frame 0!
   */
  enqueueAndTry(ctx, command, windowSecOverride) {
    if (command.canExecute(ctx)) {
      const ran = command.execute(ctx);
      if (ran) {
        this.executedCount += 1;
        this.recordHistory({
          command,
          enqueuedAt: this.clockSec,
          remainingSec: 0,
          maxWindowSec: windowSecOverride ?? command.windowSec ?? this.defaultWindowSec,
          attempts: 1
        });
        return true;
      }
    }
    this.enqueue(command, windowSecOverride);
    return false;
  }
  /** Clears all pending buffered commands (leaves history intact unless `clearHistory` is true). */
  clear(clearHistory = false) {
    this.queue.length = 0;
    if (clearHistory) {
      this.history.length = 0;
      this.historyCursor = 0;
      this.clockSec = 0;
      this.executedCount = 0;
      this.bufferedHitCount = 0;
      this.expiredCount = 0;
    }
  }
  recordHistory(entry) {
    if (this.historySize <= 0) return;
    if (this.historyCursor < this.history.length) {
      this.history.length = this.historyCursor;
    }
    const record = {
      at: this.clockSec,
      kind: entry.command.kind,
      actorId: entry.command.actorId,
      label: entry.command.label,
      attempts: entry.attempts,
      waitSec: Math.max(0, this.clockSec - entry.enqueuedAt),
      reversible: typeof entry.command.undo === "function",
      meta: entry.command.meta
    };
    this.history.push({ record, command: entry.command });
    if (this.history.length > this.historySize) {
      const overflow = this.history.length - this.historySize;
      this.history.splice(0, overflow);
    }
    this.historyCursor = this.history.length;
  }
  getHistory() {
    return this.history.slice(0, this.historyCursor).map((h) => h.record);
  }
  canUndo() {
    return this.historyCursor > 0 && typeof this.history[this.historyCursor - 1]?.command.undo === "function";
  }
  undo(ctx) {
    if (!this.canUndo()) return false;
    this.historyCursor -= 1;
    const item = this.history[this.historyCursor];
    item.command.undo?.(ctx);
    return true;
  }
  canRedo() {
    return this.historyCursor < this.history.length;
  }
  redo(ctx) {
    if (!this.canRedo()) return false;
    const item = this.history[this.historyCursor];
    if (!item.command.canExecute(ctx)) return false;
    const ran = item.command.execute(ctx);
    if (ran) {
      this.historyCursor += 1;
      return true;
    }
    return false;
  }
  /** Replays all recorded commands in order onto a receiver/context. */
  replay(ctx) {
    const played = [];
    for (let i = 0; i < this.historyCursor; i++) {
      const cmd = this.history[i].command;
      if (cmd.canExecute(ctx) && cmd.execute(ctx)) {
        played.push(cmd.kind);
      }
    }
    return played;
  }
  /** Compact snapshot for telemetry, automated playtests, and diegetic HUD cues. */
  getSnapshot() {
    return {
      pending: this.queue.map((e) => ({
        kind: e.command.kind,
        label: e.command.label ?? e.command.kind,
        remainingSec: e.remainingSec,
        remainingFrac: e.maxWindowSec > 0 ? Math.max(0, Math.min(1, e.remainingSec / e.maxWindowSec)) : 0,
        attempts: e.attempts
      })),
      executedCount: this.executedCount,
      bufferedHitCount: this.bufferedHitCount,
      expiredCount: this.expiredCount,
      historyCount: this.historyCursor
    };
  }
}
export {
  CommandBuffer
};
