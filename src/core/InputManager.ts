export interface ButtonState {
  pressed: boolean;
  justPressed: boolean;
  justReleased: boolean;
}

export interface PlayerInput {
  moveX: number;
  moveY: number;
  rawX: number;
  rawY: number;
  primary: ButtonState;
  primaryValue: number;
  secondary: ButtonState;
  taunt: ButtonState;
}

export interface SystemInput {
  pause: ButtonState;
  mute: ButtonState;
  tutorial: ButtonState;
  space: ButtonState;
  enter: ButtonState;
  toggle3D: ButtonState;
  navLeft: boolean;
  navRight: boolean;
  navUp: boolean;
  navDown: boolean;
}

export interface PointerInput {
  x: number;
  y: number;
  isDown: boolean;
  justPressed: boolean;
  justReleased: boolean;
  isInside: boolean;
}

export type ControllerBrand = 'xbox' | 'playstation' | 'switch' | 'generic' | 'none';

export interface ButtonLabels {
  p1Primary: string;
  p1Secondary: string;
  p1Taunt: string;
  p2Primary: string;
  p2Secondary: string;
  p2Taunt: string;
  bothPrimary: string;
}

export interface ControllerStatus {
  connected: boolean;
  name: string;
  brand: ControllerBrand;
  keyboardActive: boolean;
  anyInputSeen: boolean;
}

const RADIAL_DEADZONE = 0.2;
const TRIGGER_THRESHOLD = 0.25;
const NAV_AXIS_THRESHOLD = 0.56;
const NAV_REPEAT_INITIAL = 0.34;
const NAV_REPEAT_RATE = 0.16;
const P2_AXIS_CAL_STORAGE_KEY = 'onepad_p2_axis_cal_v1';

interface AxisTrack {
  restValue: number;
  seenOutOfRange: boolean;
  isTriggerRest: boolean;
  movedWithoutTriggers: boolean;
}

interface SavedAxisCal {
  axisX: number;
  signX: 1 | -1;
  axisY: number;
  signY: 1 | -1;
}

function createButtonState(): ButtonState {
  return { pressed: false, justPressed: false, justReleased: false };
}

function createPlayerInput(): PlayerInput {
  return {
    moveX: 0,
    moveY: 0,
    rawX: 0,
    rawY: 0,
    primary: createButtonState(),
    primaryValue: 0,
    secondary: createButtonState(),
    taunt: createButtonState(),
  };
}

function updateButton(state: ButtonState, isNowPressed: boolean): void {
  state.justPressed = isNowPressed && !state.pressed;
  state.justReleased = !isNowPressed && state.pressed;
  state.pressed = isNowPressed;
}

function applyRadialDeadzone(x: number, y: number): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag <= RADIAL_DEADZONE) {
    return { x: 0, y: 0 };
  }
  const normalized = Math.min(1, (mag - RADIAL_DEADZONE) / (1 - RADIAL_DEADZONE));
  // Precision progressive curve: steady fine control near center, crisp full speed at rim
  const curved = Math.pow(normalized, 1.85);
  const invMag = 1 / mag;
  return {
    x: x * invMag * curved,
    y: y * invMag * curved,
  };
}

function parseControllerInfo(gamepad: Gamepad): { name: string; brand: ControllerBrand } {
  const raw = gamepad.id || 'Standard Gamepad';
  const lower = raw.toLowerCase();

  if (
    lower.includes('dualsense') ||
    lower.includes('054c') ||
    lower.includes('dualshock') ||
    lower.includes('playstation') ||
    lower.includes('sony') ||
    lower.includes('wireless controller')
  ) {
    const label = lower.includes('dualsense')
      ? 'DualSense Controller'
      : lower.includes('dualshock')
        ? 'DualShock 4 Controller'
        : 'PlayStation Controller';
    return { name: label, brand: 'playstation' };
  }

  if (
    lower.includes('xbox') ||
    lower.includes('045e') ||
    lower.includes('xinput') ||
    lower.includes('microsoft')
  ) {
    const label = lower.includes('series')
      ? 'Xbox Series Controller'
      : lower.includes('360')
        ? 'Xbox 360 Controller'
        : 'Xbox Wireless Controller';
    return { name: label, brand: 'xbox' };
  }

  if (
    lower.includes('nintendo') ||
    lower.includes('057e') ||
    lower.includes('pro controller') ||
    lower.includes('joy-con') ||
    lower.includes('switch')
  ) {
    return { name: 'Switch Pro Controller', brand: 'switch' };
  }

  const cleaned = raw
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const truncated = cleaned.length > 28 ? `${cleaned.slice(0, 26)}…` : cleaned || 'USB Gamepad';
  return { name: truncated, brand: 'generic' };
}

export class InputManager {
  public readonly p1: PlayerInput = createPlayerInput();
  public readonly p2: PlayerInput = createPlayerInput();
  public readonly system: SystemInput = {
    pause: createButtonState(),
    mute: createButtonState(),
    tutorial: createButtonState(),
    space: createButtonState(),
    enter: createButtonState(),
    toggle3D: createButtonState(),
    navLeft: false,
    navRight: false,
    navUp: false,
    navDown: false,
  };
  public readonly pointer: PointerInput = {
    x: 960,
    y: 540,
    isDown: false,
    justPressed: false,
    justReleased: false,
    isInside: false,
  };
  public readonly status: ControllerStatus = {
    connected: false,
    name: '',
    brand: 'none',
    keyboardActive: false,
    anyInputSeen: false,
  };

  private readonly keysDown = new Set<string>();
  private activeGamepadIndex: number | null = null;
  private activeGamepadId = '';
  private onInteractCallback: (() => void) | null = null;

  // Smart Right-Stick axis mapping (handles non-standard DirectInput/macOS/Linux/generic pads)
  private axisTracks: AxisTrack[] = [];
  private p2AxisX = 2;
  private p2AxisY = 3;
  private p2SignX: 1 | -1 = 1;
  private p2SignY: 1 | -1 = 1;
  private p2AxisXLocked = false;
  private p2AxisYLocked = false;
  private p2ManualCalibration = false;

  private pointerDownCurrent = false;
  private pointerDownPrev = false;

  // Navigation repeat timers
  private navHeldX = 0;
  private navHeldY = 0;
  private navTimerX = 0;
  private navTimerY = 0;

  private canvas: HTMLCanvasElement | null = null;
  private logicalWidth = 1920;
  private logicalHeight = 1080;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const preventCodes = new Set([
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'Slash',
    ]);
    if (preventCodes.has(e.code)) {
      e.preventDefault();
    }
    this.keysDown.add(e.code);
    this.status.keyboardActive = true;
    this.status.anyInputSeen = true;
    this.onInteractCallback?.();
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keysDown.clear();
    this.pointerDownCurrent = false;
  };

  private readonly handleGamepadConnected = (e: GamepadEvent): void => {
    if (this.activeGamepadIndex === null) {
      this.activeGamepadIndex = e.gamepad.index;
    }
    const info = parseControllerInfo(e.gamepad);
    this.status.connected = true;
    this.status.name = info.name;
    this.status.brand = info.brand;
  };

  private readonly handleGamepadDisconnected = (e: GamepadEvent): void => {
    if (this.activeGamepadIndex === e.gamepad.index) {
      this.activeGamepadIndex = null;
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    this.updatePointerPosition(e);
    this.pointer.isInside = true;
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.updatePointerPosition(e);
    this.pointer.isInside = true;
    this.pointerDownCurrent = true;
    this.status.anyInputSeen = true;
    this.onInteractCallback?.();
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    this.updatePointerPosition(e);
    this.pointerDownCurrent = false;
  };

  private readonly handlePointerLeave = (): void => {
    this.pointer.isInside = false;
    this.pointerDownCurrent = false;
  };

  public attach(
    canvas: HTMLCanvasElement,
    logicalWidth = 1920,
    logicalHeight = 1080,
    onFirstInteraction?: () => void
  ): void {
    this.canvas = canvas;
    this.logicalWidth = logicalWidth;
    this.logicalHeight = logicalHeight;
    this.onInteractCallback = onFirstInteraction ?? null;

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);

    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);

    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this.handlePointerMove);
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    }
    window.removeEventListener('pointerup', this.handlePointerUp);
  }

  public setCanvas(canvas: HTMLCanvasElement): void {
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this.handlePointerMove);
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    }
    this.canvas = canvas;
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private updatePointerPosition(e: PointerEvent): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * this.logicalWidth;
    this.pointer.y = ((e.clientY - rect.top) / rect.height) * this.logicalHeight;
  }

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return null;
    }
    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this.activeGamepadIndex !== null) {
      const current = pads[this.activeGamepadIndex];
      if (current && current.connected) {
        return current;
      }
    }

    // Prefer standard mapped gamepads first
    let fallback: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      if (gp.mapping === 'standard') {
        this.activeGamepadIndex = gp.index;
        return gp;
      }
      if (!fallback) {
        fallback = gp;
      }
    }

    if (fallback) {
      this.activeGamepadIndex = fallback.index;
      return fallback;
    }

    this.activeGamepadIndex = null;
    return null;
  }

  private readGamepadButton(gp: Gamepad | null, index: number): { pressed: boolean; value: number } {
    if (!gp || index >= gp.buttons.length) {
      return { pressed: false, value: 0 };
    }
    const btn = gp.buttons[index];
    if (!btn) return { pressed: false, value: 0 };
    return {
      pressed: btn.pressed || btn.value > 0.5,
      value: typeof btn.value === 'number' ? btn.value : btn.pressed ? 1 : 0,
    };
  }

  private safeAxis(gp: Gamepad | null, index: number): number {
    if (!gp || index < 0 || index >= gp.axes.length) return 0;
    const v = gp.axes[index];
    if (!Number.isFinite(v) || Math.abs(v) > 1.15) return 0;
    return Math.max(-1, Math.min(1, v));
  }

  private resetAxisTrackingForGamepad(gp: Gamepad | null): void {
    this.axisTracks = [];
    this.p2AxisX = 2;
    this.p2AxisY = 3;
    this.p2SignX = 1;
    this.p2SignY = 1;
    this.p2AxisXLocked = false;
    this.p2AxisYLocked = false;
    this.p2ManualCalibration = false;
    this.activeGamepadId = gp ? gp.id || 'gamepad' : '';

    if (!gp) return;

    // Restore any saved manual calibration for this exact controller model
    try {
      const raw = window.localStorage.getItem(P2_AXIS_CAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, SavedAxisCal>;
        const saved = parsed[this.activeGamepadId];
        if (
          saved &&
          typeof saved.axisX === 'number' &&
          typeof saved.axisY === 'number' &&
          saved.axisX >= 0 &&
          saved.axisX < gp.axes.length &&
          saved.axisY >= 0 &&
          saved.axisY < gp.axes.length &&
          saved.axisX !== saved.axisY
        ) {
          this.p2AxisX = saved.axisX;
          this.p2AxisY = saved.axisY;
          this.p2SignX = saved.signX === -1 ? -1 : 1;
          this.p2SignY = saved.signY === -1 ? -1 : 1;
          this.p2ManualCalibration = true;
          this.p2AxisXLocked = true;
          this.p2AxisYLocked = true;
        }
      }
    } catch {
      // Ignore storage failures in private/sandboxed iframes
    }
  }

  private updateAxisTrackingAndResolveP2(gp: Gamepad | null, triggersPressed: boolean): void {
    if (!gp) {
      if (this.activeGamepadId !== '') {
        this.resetAxisTrackingForGamepad(null);
      }
      return;
    }

    const gpId = gp.id || 'gamepad';
    const isXbox = this.status.brand === 'xbox';
    const isNonStandard = gp.mapping !== 'standard';

    if (gpId !== this.activeGamepadId || this.axisTracks.length !== gp.axes.length) {
      this.resetAxisTrackingForGamepad(gp);
      for (let i = 0; i < gp.axes.length; i++) {
        const v = Number.isFinite(gp.axes[i]) ? gp.axes[i] : 0;
        const outOfRange = Math.abs(v) > 1.15;
        this.axisTracks.push({
          restValue: v,
          seenOutOfRange: outOfRange,
          isTriggerRest: !outOfRange && Math.abs(v) > 0.78,
          movedWithoutTriggers: false,
        });
      }

      // Apply immediate known Xbox 360 non-standard presets if no manual calibration exists
      if (!this.p2ManualCalibration && isNonStandard && isXbox && gp.axes.length >= 5) {
        const ax2Rest = this.axisTracks[2]?.restValue ?? 0;
        const ax5Rest = this.axisTracks[5]?.restValue ?? 0;
        if (gp.axes.length >= 6 && ax2Rest < -0.75 && ax5Rest < -0.75) {
          // Linux / macOS xpad Xbox 360: axes[2]=LT (-1..1), axes[3]=RX, axes[4]=RY, axes[5]=RT (-1..1)
          this.p2AxisX = 3;
          this.p2AxisY = 4;
        } else if (gp.axes.length === 5 && Math.abs(ax2Rest) < 0.25) {
          // Windows DirectInput Xbox 360: axes[2]=Combined Z-Triggers (0), axes[3]=RY, axes[4]=RX
          this.p2AxisX = 4;
          this.p2AxisY = 3;
        }
      }
    }

    // Update per-axis diagnostics every frame
    for (let i = 0; i < gp.axes.length; i++) {
      const v = Number.isFinite(gp.axes[i]) ? gp.axes[i] : 0;
      const track = this.axisTracks[i];
      if (!track) continue;
      if (Math.abs(v) > 1.15) {
        track.seenOutOfRange = true;
      }
      if (!track.seenOutOfRange && !track.isTriggerRest && !triggersPressed && Math.abs(v) > 0.28) {
        track.movedWithoutTriggers = true;
      }
    }

    // Standard 4-axis gamepads always use axes[2] & axes[3] unless manually calibrated
    if (this.p2ManualCalibration || gp.axes.length <= 4) {
      return;
    }

    const isCenteredCandidate = (idx: number): boolean => {
      if (idx < 2 || idx >= gp.axes.length) return false;
      const t = this.axisTracks[idx];
      return Boolean(t && !t.seenOutOfRange && !t.isTriggerRest);
    };

    // Pass 1: Immediately skip axes that rest at +/-1 (triggers) or out-of-range (Windows Hat Switch)
    if (!isCenteredCandidate(this.p2AxisX)) {
      const orderX = [2, 3, 4, 5, 6, 7];
      for (const idx of orderX) {
        if (idx !== this.p2AxisY && isCenteredCandidate(idx)) {
          this.p2AxisX = idx;
          break;
        }
      }
    }
    if (!isCenteredCandidate(this.p2AxisY)) {
      const orderY = [3, 4, 5, 2, 6, 7];
      for (const idx of orderY) {
        if (idx !== this.p2AxisX && isCenteredCandidate(idx)) {
          this.p2AxisY = idx;
          break;
        }
      }
    }

    // Pass 2: Lock current axis once it moves cleanly without trigger presses
    if (
      !this.p2AxisXLocked &&
      isCenteredCandidate(this.p2AxisX) &&
      !triggersPressed &&
      Math.abs(this.safeAxis(gp, this.p2AxisX)) > 0.28
    ) {
      this.p2AxisXLocked = true;
    }
    if (
      !this.p2AxisYLocked &&
      isCenteredCandidate(this.p2AxisY) &&
      !triggersPressed &&
      Math.abs(this.safeAxis(gp, this.p2AxisY)) > 0.28
    ) {
      this.p2AxisYLocked = true;
    }

    // Pass 3: Live auto-promotion — if default X (axes[2]) is sitting flat at 0 (e.g. unused or Z-trigger)
    // while Right Stick left/right is actually on axes[4], axes[5], axes[6], or axes[7], latch immediately!
    if (!this.p2AxisXLocked && Math.abs(this.safeAxis(gp, this.p2AxisX)) < 0.14) {
      const altX = [4, 5, 2, 3, 6, 7];
      for (const idx of altX) {
        if (idx === this.p2AxisX || idx === this.p2AxisY) continue;
        if (!isCenteredCandidate(idx)) continue;
        if (Math.abs(this.safeAxis(gp, idx)) > 0.26) {
          this.p2AxisX = idx;
          this.p2AxisXLocked = true;
          break;
        }
      }
    }

    if (!this.p2AxisYLocked && Math.abs(this.safeAxis(gp, this.p2AxisY)) < 0.14) {
      const altY = [5, 4, 3, 2, 6, 7];
      for (const idx of altY) {
        if (idx === this.p2AxisX || idx === this.p2AxisY) continue;
        if (!isCenteredCandidate(idx)) continue;
        if (Math.abs(this.safeAxis(gp, idx)) > 0.26) {
          this.p2AxisY = idx;
          this.p2AxisYLocked = true;
          break;
        }
      }
    }
  }

  /** Detect strongest deflected non-P1 axis for 2-step Right Stick calibration */
  public detectStrongestRightAxis(
    excludeIndex?: number
  ): { index: number; sign: 1 | -1 } | null {
    const gp = this.getActiveGamepad();
    if (!gp || gp.axes.length <= 2) return null;

    let bestIndex = -1;
    let bestDelta = 0.52;
    let bestSign: 1 | -1 = 1;

    for (let i = 2; i < gp.axes.length; i++) {
      if (i === excludeIndex) continue;
      const track = this.axisTracks[i];
      if (track?.seenOutOfRange) continue;
      const v = gp.axes[i];
      if (!Number.isFinite(v) || Math.abs(v) > 1.15) continue;
      const base = track ? track.restValue : 0;
      const delta = Math.abs(v - base);
      if (delta > bestDelta && Math.abs(v) > 0.48) {
        bestDelta = delta;
        bestIndex = i;
        bestSign = v - base >= 0 ? 1 : -1;
      }
    }

    if (bestIndex === -1) return null;
    return { index: bestIndex, sign: bestSign };
  }

  public setRightStickMapping(
    axisX: number,
    signX: 1 | -1,
    axisY: number,
    signY: 1 | -1
  ): void {
    this.p2AxisX = axisX;
    this.p2SignX = signX;
    this.p2AxisY = axisY;
    this.p2SignY = signY;
    this.p2AxisXLocked = true;
    this.p2AxisYLocked = true;
    this.p2ManualCalibration = true;

    if (!this.activeGamepadId) return;
    try {
      const raw = window.localStorage.getItem(P2_AXIS_CAL_STORAGE_KEY);
      const parsed: Record<string, SavedAxisCal> = raw ? (JSON.parse(raw) as Record<string, SavedAxisCal>) : {};
      parsed[this.activeGamepadId] = { axisX, signX, axisY, signY };
      window.localStorage.setItem(P2_AXIS_CAL_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // Ignore storage failures
    }
  }

  public resetRightStickMapping(): void {
    const gp = this.getActiveGamepad();
    this.p2AxisX = 2;
    this.p2AxisY = 3;
    this.p2SignX = 1;
    this.p2SignY = 1;
    this.p2AxisXLocked = false;
    this.p2AxisYLocked = false;
    this.p2ManualCalibration = false;

    if (this.activeGamepadId) {
      try {
        const raw = window.localStorage.getItem(P2_AXIS_CAL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, SavedAxisCal>;
          delete parsed[this.activeGamepadId];
          window.localStorage.setItem(P2_AXIS_CAL_STORAGE_KEY, JSON.stringify(parsed));
        }
      } catch {
        // Ignore storage failures
      }
    }

    if (gp) {
      this.activeGamepadId = '';
      this.updateAxisTrackingAndResolveP2(gp, false);
    }
  }

  public getRightStickMappingInfo(): {
    axisX: number;
    signX: 1 | -1;
    axisY: number;
    signY: 1 | -1;
    axisCount: number;
    manual: boolean;
  } {
    const gp = this.getActiveGamepad();
    return {
      axisX: this.p2AxisX,
      signX: this.p2SignX,
      axisY: this.p2AxisY,
      signY: this.p2SignY,
      axisCount: gp ? gp.axes.length : 0,
      manual: this.p2ManualCalibration,
    };
  }

  public getButtonLabels(): ButtonLabels {
    if (this.status.brand === 'playstation') {
      return {
        p1Primary: 'L2',
        p1Secondary: 'L1',
        p1Taunt: 'D-Up',
        p2Primary: 'R2',
        p2Secondary: 'R1',
        p2Taunt: 'Cross',
        bothPrimary: 'L2 + R2',
      };
    }
    if (this.status.brand === 'switch') {
      return {
        p1Primary: 'ZL',
        p1Secondary: 'L',
        p1Taunt: 'D-Up',
        p2Primary: 'ZR',
        p2Secondary: 'R',
        p2Taunt: 'B',
        bothPrimary: 'ZL + ZR',
      };
    }
    // Xbox 360 / Xbox / default
    return {
      p1Primary: 'LT',
      p1Secondary: 'LB',
      p1Taunt: 'D-Up',
      p2Primary: 'RT',
      p2Secondary: 'RB',
      p2Taunt: 'A',
      bothPrimary: 'LT + RT',
    };
  }

  private readXboxNonStandardTriggers(gp: Gamepad | null): { lt: number; rt: number } {
    if (!gp || gp.mapping === 'standard' || this.status.brand !== 'xbox') {
      return { lt: 0, rt: 0 };
    }
    // Case A: xpad / macOS 6+ axes where LT is axes[2] (-1..1) and RT is axes[5] (-1..1)
    if (
      gp.axes.length >= 6 &&
      this.axisTracks[2]?.isTriggerRest &&
      this.axisTracks[5]?.isTriggerRest &&
      this.p2AxisX !== 2 &&
      this.p2AxisY !== 2 &&
      this.p2AxisX !== 5 &&
      this.p2AxisY !== 5
    ) {
      const lt = Math.max(0, Math.min(1, (this.safeAxis(gp, 2) + 1) * 0.5));
      const rt = Math.max(0, Math.min(1, (this.safeAxis(gp, 5) + 1) * 0.5));
      return { lt, rt };
    }
    // Case B: macOS alternate 6-axis where LT is axes[4] (-1..1) and RT is axes[5] (-1..1)
    if (
      gp.axes.length >= 6 &&
      this.axisTracks[4]?.isTriggerRest &&
      this.axisTracks[5]?.isTriggerRest &&
      this.p2AxisX !== 4 &&
      this.p2AxisY !== 4 &&
      this.p2AxisX !== 5 &&
      this.p2AxisY !== 5
    ) {
      const lt = Math.max(0, Math.min(1, (this.safeAxis(gp, 4) + 1) * 0.5));
      const rt = Math.max(0, Math.min(1, (this.safeAxis(gp, 5) + 1) * 0.5));
      return { lt, rt };
    }
    // Case C: Windows DirectInput 5-axis Xbox 360 where axes[2] is combined Z-trigger (LT > 0, RT < 0)
    if (
      gp.axes.length >= 5 &&
      this.p2AxisX !== 2 &&
      this.p2AxisY !== 2 &&
      !this.axisTracks[2]?.seenOutOfRange &&
      !this.axisTracks[2]?.isTriggerRest
    ) {
      const z = this.safeAxis(gp, 2);
      return {
        lt: Math.max(0, z),
        rt: Math.max(0, -z),
      };
    }
    return { lt: 0, rt: 0 };
  }

  public update(dt: number): void {
    const gp = this.getActiveGamepad();

    if (gp) {
      const info = parseControllerInfo(gp);
      this.status.connected = true;
      this.status.name = info.name;
      this.status.brand = info.brand;
    } else {
      this.status.connected = false;
      this.status.name = '';
      this.status.brand = 'none';
    }

    // Read triggers early so axis auto-detection knows whether LT/RT are pressed
    const isNonStandardXbox = Boolean(gp && gp.mapping !== 'standard' && this.status.brand === 'xbox');
    const isLegacyXboxBtnLayout = Boolean(isNonStandardXbox && gp && gp.buttons.length <= 12);
    const gpL2Early = isLegacyXboxBtnLayout ? { pressed: false, value: 0 } : this.readGamepadButton(gp, 6);
    const gpR2Early = isLegacyXboxBtnLayout ? { pressed: false, value: 0 } : this.readGamepadButton(gp, 7);
    const triggersPressed = gpL2Early.value > TRIGGER_THRESHOLD || gpR2Early.value > TRIGGER_THRESHOLD;
    this.updateAxisTrackingAndResolveP2(gp, triggersPressed);

    const xboxAxisTriggers = this.readXboxNonStandardTriggers(gp);

    // --- Gamepad Axes ---
    const gpP1RawX = this.safeAxis(gp, 0);
    const gpP1RawY = this.safeAxis(gp, 1);
    const gpP2RawX = this.safeAxis(gp, this.p2AxisX) * this.p2SignX;
    const gpP2RawY = this.safeAxis(gp, this.p2AxisY) * this.p2SignY;

    const gpP1Stick = applyRadialDeadzone(gpP1RawX, gpP1RawY);
    const gpP2Stick = applyRadialDeadzone(gpP2RawX, gpP2RawY);

    // --- Keyboard Movement ---
    let kbP1X = (this.keysDown.has('KeyD') ? 1 : 0) - (this.keysDown.has('KeyA') ? 1 : 0);
    let kbP1Y = (this.keysDown.has('KeyS') ? 1 : 0) - (this.keysDown.has('KeyW') ? 1 : 0);
    if (kbP1X !== 0 && kbP1Y !== 0) {
      const inv = Math.SQRT1_2;
      kbP1X *= inv;
      kbP1Y *= inv;
    }

    let kbP2X = (this.keysDown.has('ArrowRight') ? 1 : 0) - (this.keysDown.has('ArrowLeft') ? 1 : 0);
    let kbP2Y = (this.keysDown.has('ArrowDown') ? 1 : 0) - (this.keysDown.has('ArrowUp') ? 1 : 0);
    if (kbP2X !== 0 && kbP2Y !== 0) {
      const inv = Math.SQRT1_2;
      kbP2X *= inv;
      kbP2Y *= inv;
    }

    // Merge gamepad + keyboard seamlessly (whichever has stronger magnitude wins or adds clamped)
    const p1X = Math.max(-1, Math.min(1, gpP1Stick.x + kbP1X));
    const p1Y = Math.max(-1, Math.min(1, gpP1Stick.y + kbP1Y));
    const p1Mag = Math.hypot(p1X, p1Y);
    this.p1.moveX = p1Mag > 1 ? p1X / p1Mag : p1X;
    this.p1.moveY = p1Mag > 1 ? p1Y / p1Mag : p1Y;
    this.p1.rawX = Math.max(-1, Math.min(1, gpP1RawX + kbP1X));
    this.p1.rawY = Math.max(-1, Math.min(1, gpP1RawY + kbP1Y));

    const p2X = Math.max(-1, Math.min(1, gpP2Stick.x + kbP2X));
    const p2Y = Math.max(-1, Math.min(1, gpP2Stick.y + kbP2Y));
    const p2Mag = Math.hypot(p2X, p2Y);
    this.p2.moveX = p2Mag > 1 ? p2X / p2Mag : p2X;
    this.p2.moveY = p2Mag > 1 ? p2Y / p2Mag : p2Y;
    this.p2.rawX = Math.max(-1, Math.min(1, gpP2RawX + kbP2X));
    this.p2.rawY = Math.max(-1, Math.min(1, gpP2RawY + kbP2Y));

    // --- P1 Buttons (LT/L2=6 or Xbox axis, LB/L1=4, Taunt=D-Pad Up 12 or Hat axis) ---
    const gpL2 = isLegacyXboxBtnLayout
      ? { pressed: xboxAxisTriggers.lt > TRIGGER_THRESHOLD, value: xboxAxisTriggers.lt }
      : this.readGamepadButton(gp, 6);
    const kbL2 =
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('KeyE') ||
      this.keysDown.has('Space') ||
      this.keysDown.has('KeyF') ||
      this.keysDown.has('KeyC') ||
      (this.pointer.isInside && this.pointer.isDown);
    const p1PrimaryValue = Math.max(gpL2.value, xboxAxisTriggers.lt, kbL2 ? 1 : 0);
    this.p1.primaryValue = p1PrimaryValue;
    updateButton(this.p1.primary, p1PrimaryValue > TRIGGER_THRESHOLD);

    const gpL1 = this.readGamepadButton(gp, 4);
    const kbL1 =
      this.keysDown.has('KeyQ') ||
      this.keysDown.has('KeyR') ||
      this.keysDown.has('KeyX') ||
      this.keysDown.has('KeyV');
    updateButton(this.p1.secondary, gpL1.pressed || kbL1);

    const dpadAxisY =
      isNonStandardXbox && gp && gp.axes.length >= 8 && this.p2AxisX !== 7 && this.p2AxisY !== 7
        ? this.safeAxis(gp, 7)
        : 0;
    const dpadAxisX =
      isNonStandardXbox && gp && gp.axes.length >= 8 && this.p2AxisX !== 6 && this.p2AxisY !== 6
        ? this.safeAxis(gp, 6)
        : 0;

    const gpP1Taunt = this.readGamepadButton(gp, 12).pressed || dpadAxisY < -0.5;
    const kbP1Taunt = this.keysDown.has('Digit1');
    updateButton(this.p1.taunt, gpP1Taunt || kbP1Taunt);

    // --- P2 Buttons (RT/R2=7 or Xbox axis, RB/R1=5, Taunt=Face Button 0 A/Cross) ---
    const gpR2 = isLegacyXboxBtnLayout
      ? { pressed: xboxAxisTriggers.rt > TRIGGER_THRESHOLD, value: xboxAxisTriggers.rt }
      : this.readGamepadButton(gp, 7);
    const kbR2 =
      this.keysDown.has('Enter') ||
      this.keysDown.has('Slash') ||
      this.keysDown.has('ShiftRight') ||
      this.keysDown.has('KeyL') ||
      this.keysDown.has('Numpad0') ||
      this.keysDown.has('NumpadEnter');
    const p2PrimaryValue = Math.max(gpR2.value, xboxAxisTriggers.rt, kbR2 ? 1 : 0);
    this.p2.primaryValue = p2PrimaryValue;
    updateButton(this.p2.primary, p2PrimaryValue > TRIGGER_THRESHOLD);

    const gpR1 = this.readGamepadButton(gp, 5);
    const kbR1 =
      this.keysDown.has('Period') ||
      this.keysDown.has('KeyO') ||
      this.keysDown.has('KeyK') ||
      this.keysDown.has('Quote') ||
      this.keysDown.has('NumpadDecimal');
    updateButton(this.p2.secondary, gpR1.pressed || kbR1);

    const gpP2Taunt = this.readGamepadButton(gp, 0);
    const kbP2Taunt = this.keysDown.has('Digit0');
    updateButton(this.p2.taunt, gpP2Taunt.pressed || kbP2Taunt);

    // --- System Buttons ---
    const gpStart =
      this.readGamepadButton(gp, 9).pressed ||
      (isLegacyXboxBtnLayout && this.readGamepadButton(gp, 7).pressed);
    updateButton(this.system.pause, gpStart || this.keysDown.has('Escape'));
    updateButton(this.system.mute, this.keysDown.has('KeyM'));
    updateButton(this.system.tutorial, this.keysDown.has('KeyT'));
    updateButton(this.system.space, this.keysDown.has('Space'));
    updateButton(this.system.enter, this.keysDown.has('Enter'));
    updateButton(this.system.toggle3D, this.keysDown.has('F2'));

    // Unlock audio if any gamepad button was pressed
    if (
      gp &&
      (this.p1.primary.justPressed ||
        this.p1.secondary.justPressed ||
        this.p1.taunt.justPressed ||
        this.p2.primary.justPressed ||
        this.p2.secondary.justPressed ||
        this.p2.taunt.justPressed ||
        this.system.pause.justPressed)
    ) {
      this.status.anyInputSeen = true;
      this.onInteractCallback?.();
    }

    // --- Menu Directional Navigation (either stick, D-Pad, or keyboard) ---
    const dpadLeft = this.readGamepadButton(gp, 14).pressed || dpadAxisX < -0.5;
    const dpadRight = this.readGamepadButton(gp, 15).pressed || dpadAxisX > 0.5;
    const dpadUp = this.readGamepadButton(gp, 12).pressed || dpadAxisY < -0.5;
    const dpadDown = this.readGamepadButton(gp, 13).pressed || dpadAxisY > 0.5;

    const rawNavX =
      (this.p1.moveX > NAV_AXIS_THRESHOLD ||
      this.p2.moveX > NAV_AXIS_THRESHOLD ||
      dpadRight
        ? 1
        : 0) -
      (this.p1.moveX < -NAV_AXIS_THRESHOLD ||
      this.p2.moveX < -NAV_AXIS_THRESHOLD ||
      dpadLeft
        ? 1
        : 0);

    const rawNavY =
      (this.p1.moveY > NAV_AXIS_THRESHOLD ||
      this.p2.moveY > NAV_AXIS_THRESHOLD ||
      dpadDown
        ? 1
        : 0) -
      (this.p1.moveY < -NAV_AXIS_THRESHOLD ||
      this.p2.moveY < -NAV_AXIS_THRESHOLD ||
      dpadUp
        ? 1
        : 0);

    this.system.navLeft = false;
    this.system.navRight = false;
    this.system.navUp = false;
    this.system.navDown = false;

    if (rawNavX !== 0) {
      if (rawNavX !== this.navHeldX) {
        this.navHeldX = rawNavX;
        this.navTimerX = NAV_REPEAT_INITIAL;
        if (rawNavX < 0) this.system.navLeft = true;
        else this.system.navRight = true;
      } else {
        this.navTimerX -= dt;
        if (this.navTimerX <= 0) {
          this.navTimerX = NAV_REPEAT_RATE;
          if (rawNavX < 0) this.system.navLeft = true;
          else this.system.navRight = true;
        }
      }
    } else {
      this.navHeldX = 0;
      this.navTimerX = 0;
    }

    if (rawNavY !== 0) {
      if (rawNavY !== this.navHeldY) {
        this.navHeldY = rawNavY;
        this.navTimerY = NAV_REPEAT_INITIAL;
        if (rawNavY < 0) this.system.navUp = true;
        else this.system.navDown = true;
      } else {
        this.navTimerY -= dt;
        if (this.navTimerY <= 0) {
          this.navTimerY = NAV_REPEAT_RATE;
          if (rawNavY < 0) this.system.navUp = true;
          else this.system.navDown = true;
        }
      }
    } else {
      this.navHeldY = 0;
      this.navTimerY = 0;
    }

    // --- Pointer Edges ---
    this.pointer.justPressed = this.pointerDownCurrent && !this.pointerDownPrev;
    this.pointer.justReleased = !this.pointerDownCurrent && this.pointerDownPrev;
    this.pointer.isDown = this.pointerDownCurrent;
    this.pointerDownPrev = this.pointerDownCurrent;
  }

  private lastContinuousRumbleMs = 0;

  public rumble(intensity: number, durationMs: number, weakOverride?: number): void {
    try {
      const gp = this.getActiveGamepad();
      if (!gp) return;
      const clampedIntensity = Math.max(0, Math.min(1, intensity));
      const clampedDuration = Math.max(10, Math.min(2000, durationMs));
      const weakMag =
        weakOverride !== undefined
          ? Math.max(0, Math.min(1, weakOverride))
          : Math.min(1, clampedIntensity * 0.85);
      const actuator = (gp as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<string> | void;
        };
      }).vibrationActuator;

      if (actuator && typeof actuator.playEffect === 'function') {
        const res = actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: clampedDuration,
          weakMagnitude: weakMag,
          strongMagnitude: clampedIntensity,
        });
        if (res && typeof (res as Promise<string>).catch === 'function') {
          (res as Promise<string>).catch(() => {
            // Silently ignore unsupported browser rumble rejections
          });
        }
      }
    } catch {
      // Safe fallback on unsupported browsers
    }
  }

  /** Tiny crisp tactile tick (15ms, light) on grab, chop, or burger stack */
  public rumbleTick(): void {
    this.rumble(0.16, 15, 0.26);
  }

  /** Double happy haptic pulse on Alley-Oop catch or Order Served */
  public rumbleDouble(strength = 0.42): void {
    this.rumble(strength, 55, Math.min(1, strength * 1.1));
    window.setTimeout(() => {
      this.rumble(Math.min(1, strength * 1.15), 75, Math.min(1, strength * 1.2));
    }, 85);
  }

  /** Sharp punchy thump (120ms, strong) on Hand Slap or Rat Bonk */
  public rumbleHeavy(strength = 0.88): void {
    this.rumble(strength, 120, Math.min(1, strength * 0.95));
  }

  /** Continuous low-intensity rumble while spraying Fire Extinguisher or during Grease Fire */
  public rumbleContinuous(intensity = 0.24): void {
    const now = performance.now();
    if (now - this.lastContinuousRumbleMs < 95) return;
    this.lastContinuousRumbleMs = now;
    this.rumble(intensity * 0.72, 115, intensity);
  }
}
