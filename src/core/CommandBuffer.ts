/**
 * First-principles Command Pattern & Bounded Input Buffer.
 *
 * Actions are reified into small objects that know:
 *   - `canExecute(ctx)`: whether preconditions / blocking tags currently allow running
 *   - `execute(ctx)`: perform the action against the receiver/world
 *   - `onExpire?(ctx)`: optional fallback if a buffered command times out (e.g. empty air swipe)
 *   - `undo?(ctx)`: optional inverse for reversible commands (history / undo-redo / replay)
 *
 * Decoupling intent capture from execution solves three problems with one structure:
 *   1. Input Buffering: early presses (during hit-stop, cooldowns, or while arriving at a target)
 *      are remembered for a short configurable window and fire on the exact first valid frame.
 *   2. Shared Player & AI Execution: players and enemies/NPCs pick commands and submit them
 *      through the same buffer & blocking-tag rules.
 *   3. Replay / Undo-Redo History: executed commands are recorded in a bounded ring buffer.
 */

export interface Command<TContext, TKind extends string = string> {
  readonly kind: TKind;
  readonly actorId: string;
  readonly label?: string;
  /** Optional custom TTL override in seconds for this command instance */
  readonly windowSec?: number;
  /** When true, bypasses FIFO waiting if this command is immediately executable */
  readonly bypassQueue?: boolean;
  /** Optional metadata snapshot stored in the replay/audit history */
  readonly meta?: Readonly<Record<string, unknown>>;
  /** Returns true when preconditions / blocking tags allow this command to run now. */
  canExecute(ctx: TContext): boolean;
  /** Executes the command. Return true if the command succeeded and should be consumed. */
  execute(ctx: TContext): boolean;
  /** Called only when a buffered command expires without executing. */
  onExpire?(ctx: TContext): void;
  /** Optional inverse operation for reversible commands (building/editor/undo flows). */
  undo?(ctx: TContext): void;
}

export interface BufferedCommandEntry<TContext, TKind extends string = string> {
  command: Command<TContext, TKind>;
  enqueuedAt: number;
  remainingSec: number;
  maxWindowSec: number;
  attempts: number;
}

export interface CommandHistoryEntry<TKind extends string = string> {
  readonly at: number;
  readonly kind: TKind;
  readonly actorId: string;
  readonly label?: string;
  readonly attempts: number;
  readonly waitSec: number;
  readonly reversible: boolean;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface CommandBufferSnapshot<TKind extends string = string> {
  readonly pending: ReadonlyArray<{
    readonly kind: TKind;
    readonly label: string;
    readonly remainingSec: number;
    readonly remainingFrac: number;
    readonly attempts: number;
  }>;
  readonly executedCount: number;
  readonly bufferedHitCount: number;
  readonly expiredCount: number;
  readonly historyCount: number;
}

export interface CommandBufferConfig {
  /** Maximum commands held in the buffer at once (commonly 1-2 for action games). */
  maxSize?: number;
  /** Default lifetime in seconds before a queued command expires (commonly 0.16-0.30s). */
  defaultWindowSec?: number;
  /** Max commands executed in a single simulation tick (default 1 to prevent same-frame collapse). */
  maxExecutionsPerTick?: number;
  /** Maximum executed command records retained for replay/debugging. */
  historySize?: number;
  /** If true, enqueueing a command with the same `kind` refreshes & replaces the existing entry. */
  dedupeByKind?: boolean;
}

export class CommandBuffer<TContext, TKind extends string = string> {
  public readonly maxSize: number;
  public readonly defaultWindowSec: number;
  public readonly maxExecutionsPerTick: number;
  public readonly historySize: number;
  public readonly dedupeByKind: boolean;

  private readonly queue: BufferedCommandEntry<TContext, TKind>[] = [];
  private readonly history: Array<{
    record: CommandHistoryEntry<TKind>;
    command: Command<TContext, TKind>;
  }> = [];
  private historyCursor = 0; // Points one past the last active (non-undone) history entry

  private clockSec = 0;
  private executedCount = 0;
  private bufferedHitCount = 0;
  private expiredCount = 0;

  constructor(config: CommandBufferConfig = {}) {
    this.maxSize = Math.max(1, Math.floor(config.maxSize ?? 2));
    this.defaultWindowSec = Math.max(0.02, config.defaultWindowSec ?? 0.24);
    this.maxExecutionsPerTick = Math.max(1, Math.floor(config.maxExecutionsPerTick ?? 1));
    this.historySize = Math.max(0, Math.floor(config.historySize ?? 64));
    this.dedupeByKind = config.dedupeByKind ?? true;
  }

  /** Current number of commands waiting in the buffer. */
  public get size(): number {
    return this.queue.length;
  }

  /** Total commands executed through this buffer. */
  public get totalExecuted(): number {
    return this.executedCount;
  }

  /** Total commands that waited >= 1 failed frame and later succeeded (saved inputs!). */
  public get bufferedHits(): number {
    return this.bufferedHitCount;
  }

  /** Total commands discarded after timing out. */
  public get totalExpired(): number {
    return this.expiredCount;
  }

  /** Returns the front-most pending command entry without removing it. */
  public peek(): BufferedCommandEntry<TContext, TKind> | null {
    return this.queue.length > 0 ? this.queue[0] : null;
  }

  /** Returns true if a command with the given kind is currently waiting in the queue. */
  public hasPending(kind: TKind): boolean {
    return this.queue.some((entry) => entry.command.kind === kind);
  }

  /** Cancels any buffered commands matching the given kind. Returns how many were removed. */
  public cancel(kind: TKind): number {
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
  public enqueue(command: Command<TContext, TKind>, windowSecOverride?: number): void {
    const windowSec = Math.max(0.02, windowSecOverride ?? command.windowSec ?? this.defaultWindowSec);

    if (this.dedupeByKind) {
      const existingIdx = this.queue.findIndex((e) => e.command.kind === command.kind);
      if (existingIdx !== -1) {
        this.queue[existingIdx] = {
          command,
          enqueuedAt: this.clockSec,
          remainingSec: windowSec,
          maxWindowSec: windowSec,
          attempts: 0,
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
      attempts: 0,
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
  public process(ctx: TContext, dt: number): TKind[] {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.clockSec += safeDt;

    const executedKinds: TKind[] = [];
    if (this.queue.length === 0) return executedKinds;

    // 1. Try executing ready commands before expiring so a command that becomes valid
    //    on its final boundary frame still feels crisp and generous.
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

    // 2. Age remaining queued commands and expire stale ones.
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
  public enqueueAndTry(ctx: TContext, command: Command<TContext, TKind>, windowSecOverride?: number): boolean {
    if (command.canExecute(ctx)) {
      const ran = command.execute(ctx);
      if (ran) {
        this.executedCount += 1;
        this.recordHistory({
          command,
          enqueuedAt: this.clockSec,
          remainingSec: 0,
          maxWindowSec: windowSecOverride ?? command.windowSec ?? this.defaultWindowSec,
          attempts: 1,
        });
        return true;
      }
    }
    this.enqueue(command, windowSecOverride);
    return false;
  }

  /** Clears all pending buffered commands (leaves history intact unless `clearHistory` is true). */
  public clear(clearHistory = false): void {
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

  private recordHistory(entry: BufferedCommandEntry<TContext, TKind>): void {
    if (this.historySize <= 0) return;
    // Branching after an undo truncates the redo tail
    if (this.historyCursor < this.history.length) {
      this.history.length = this.historyCursor;
    }
    const record: CommandHistoryEntry<TKind> = {
      at: this.clockSec,
      kind: entry.command.kind,
      actorId: entry.command.actorId,
      label: entry.command.label,
      attempts: entry.attempts,
      waitSec: Math.max(0, this.clockSec - entry.enqueuedAt),
      reversible: typeof entry.command.undo === 'function',
      meta: entry.command.meta,
    };
    this.history.push({ record, command: entry.command });
    if (this.history.length > this.historySize) {
      const overflow = this.history.length - this.historySize;
      this.history.splice(0, overflow);
    }
    this.historyCursor = this.history.length;
  }

  public getHistory(): ReadonlyArray<CommandHistoryEntry<TKind>> {
    return this.history.slice(0, this.historyCursor).map((h) => h.record);
  }

  public canUndo(): boolean {
    return this.historyCursor > 0 && typeof this.history[this.historyCursor - 1]?.command.undo === 'function';
  }

  public undo(ctx: TContext): boolean {
    if (!this.canUndo()) return false;
    this.historyCursor -= 1;
    const item = this.history[this.historyCursor];
    item.command.undo?.(ctx);
    return true;
  }

  public canRedo(): boolean {
    return this.historyCursor < this.history.length;
  }

  public redo(ctx: TContext): boolean {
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
  public replay(ctx: TContext): TKind[] {
    const played: TKind[] = [];
    for (let i = 0; i < this.historyCursor; i++) {
      const cmd = this.history[i].command;
      if (cmd.canExecute(ctx) && cmd.execute(ctx)) {
        played.push(cmd.kind);
      }
    }
    return played;
  }

  /** Compact snapshot for telemetry, automated playtests, and diegetic HUD cues. */
  public getSnapshot(): CommandBufferSnapshot<TKind> {
    return {
      pending: this.queue.map((e) => ({
        kind: e.command.kind,
        label: e.command.label ?? e.command.kind,
        remainingSec: e.remainingSec,
        remainingFrac: e.maxWindowSec > 0 ? Math.max(0, Math.min(1, e.remainingSec / e.maxWindowSec)) : 0,
        attempts: e.attempts,
      })),
      executedCount: this.executedCount,
      bufferedHitCount: this.bufferedHitCount,
      expiredCount: this.expiredCount,
      historyCount: this.historyCursor,
    };
  }
}
