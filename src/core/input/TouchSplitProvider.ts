import {
  applyRadialDeadzone,
  type InputPollContext,
  type InputProvider,
  type ProviderSample,
  type TouchButtonVisual,
  type TouchGrabMode,
  type TouchOverlayState,
  type TouchPlayMode,
  type TouchStickVisual,
} from './InputTypes';

const TOUCH_DEADZONE = 0.14;
const JOYSTICK_RADIUS = 88;
const P1_COLOR = '#00E5FF';
const P2_COLOR = '#FF2E7E';
const TOUCH_PREF_STORAGE_KEY = 'clumsychef_touch_prefs_v1';

interface ButtonSpec {
  id: string;
  player: 1 | 2;
  role: 'primary' | 'secondary' | 'taunt';
  x: number;
  y: number;
  r: number;
  label: string;
  subLabel?: string;
  color: string;
  toggleGrab?: boolean;
}

interface StickTrackState {
  pointerId: number | null;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  defaultX: number;
  defaultY: number;
  rawX: number;
  rawY: number;
}

interface TouchPrefs {
  mode: TouchPlayMode;
  grabMode: TouchGrabMode;
  mirrored: boolean;
}

function createStickState(defaultX: number, defaultY: number): StickTrackState {
  return {
    pointerId: null,
    baseX: defaultX,
    baseY: defaultY,
    knobX: defaultX,
    knobY: defaultY,
    defaultX,
    defaultY,
    rawX: 0,
    rawY: 0,
  };
}

/**
 * Multi-touch virtual controller provider supporting:
 * - Mode A ('single-p1' / 'single-p2'): Two-Phone online ergonomic two-thumb layout
 * - Mode B ('split-tabletop'): One-device half-screen co-op split with Tap-Toggle Grab or Trigger-Claw
 */
export class TouchSplitProvider implements InputProvider {
  public readonly id = 'touch-split';

  public mode: TouchPlayMode = 'off';
  public grabMode: TouchGrabMode = 'tap-toggle';
  public mirrored = false;
  public touchDetected = false;
  public menusActive = true;
  public autoEnableSplitOnTouch = true;

  private logicalWidth = 1920;
  private logicalHeight = 1080;

  private readonly stick1 = createStickState(210, 860);
  private readonly stick2 = createStickState(1710, 860);

  // Maps active button spec id -> owning pointerId for clean multi-touch isolation
  private readonly buttonPointerMap = new Map<string, number>();
  // Maps pointerId -> active target ('stick1' | 'stick2' | buttonId)
  private readonly pointerOwners = new Map<number, string>();

  // Persistent tap-toggle grab states per player (Mode B Tap-Toggle default)
  private grabToggledP1 = false;
  private grabToggledP2 = false;

  constructor() {
    this.loadPrefs();
  }

  private loadPrefs(): void {
    try {
      const raw = window.localStorage.getItem(TOUCH_PREF_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<TouchPrefs>;
      if (
        parsed.mode === 'off' ||
        parsed.mode === 'split-tabletop' ||
        parsed.mode === 'single-p1' ||
        parsed.mode === 'single-p2'
      ) {
        this.mode = parsed.mode;
      }
      if (parsed.grabMode === 'tap-toggle' || parsed.grabMode === 'trigger-claw') {
        this.grabMode = parsed.grabMode;
      }
      if (typeof parsed.mirrored === 'boolean') {
        this.mirrored = parsed.mirrored;
      }
    } catch {
      // Ignore storage failures
    }
  }

  private savePrefs(): void {
    try {
      const payload: TouchPrefs = {
        mode: this.mode,
        grabMode: this.grabMode,
        mirrored: this.mirrored,
      };
      window.localStorage.setItem(TOUCH_PREF_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage failures
    }
  }

  public setLogicalSize(w: number, h: number): void {
    if (w > 0 && Number.isFinite(w)) this.logicalWidth = w;
    if (h > 0 && Number.isFinite(h)) this.logicalHeight = h;
  }

  public isActive(): boolean {
    return this.mode !== 'off';
  }

  public setMode(mode: TouchPlayMode, persist = true): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.reset();
    if (persist) this.savePrefs();
  }

  public setGrabMode(grabMode: TouchGrabMode, persist = true): void {
    if (this.grabMode === grabMode) return;
    this.grabMode = grabMode;
    this.reset();
    if (persist) this.savePrefs();
  }

  public toggleMirror(persist = true): void {
    this.mirrored = !this.mirrored;
    this.reset();
    if (persist) this.savePrefs();
  }

  public clearGrabToggles(): void {
    this.grabToggledP1 = false;
    this.grabToggledP2 = false;
  }

  public getButtonSpecs(): ButtonSpec[] {
    if (this.mode === 'off') return [];

    if (this.mode === 'split-tabletop') {
      const p1Toggle = this.grabMode === 'tap-toggle';
      const specs: ButtonSpec[] = [
        // P1 (Left half, thumb-reachable inside y=750..1050 bottom-right of left half)
        p1Toggle
          ? {
              id: 'p1-primary',
              player: 1,
              role: 'primary',
              x: 410,
              y: 925,
              r: 58,
              label: this.grabToggledP1 ? 'DROP' : 'PICK',
              subLabel: 'TAP',
              color: P1_COLOR,
              toggleGrab: true,
            }
          : {
              id: 'p1-primary',
              player: 1,
              role: 'primary',
              x: 92,
              y: 288,
              r: 52,
              label: 'LT',
              subLabel: 'CLAW',
              color: P1_COLOR,
            },
        {
          id: 'p1-secondary',
          player: 1,
          role: 'secondary',
          x: p1Toggle ? 545 : 415,
          y: 882,
          r: 50,
          label: 'ACT',
          subLabel: 'THROW',
          color: P1_COLOR,
        },
        {
          id: 'p1-taunt',
          player: 1,
          role: 'taunt',
          x: 668,
          y: 902,
          r: 36,
          label: 'HI!',
          color: P1_COLOR,
        },

        // P2 (Right half, mirrored ergonomically for right-side partner)
        p1Toggle
          ? {
              id: 'p2-primary',
              player: 2,
              role: 'primary',
              x: 1510,
              y: 888,
              r: 58,
              label: this.grabToggledP2 ? 'DROP' : 'PICK',
              subLabel: 'TAP',
              color: P2_COLOR,
              toggleGrab: true,
            }
          : {
              id: 'p2-primary',
              player: 2,
              role: 'primary',
              x: 1828,
              y: 288,
              r: 52,
              label: 'RT',
              subLabel: 'CLAW',
              color: P2_COLOR,
            },
        {
          id: 'p2-secondary',
          player: 2,
          role: 'secondary',
          x: p1Toggle ? 1375 : 1505,
          y: 882,
          r: 50,
          label: 'ACT',
          subLabel: 'BELL',
          color: P2_COLOR,
        },
        {
          id: 'p2-taunt',
          player: 2,
          role: 'taunt',
          x: 1252,
          y: 902,
          r: 36,
          label: 'HI!',
          color: P2_COLOR,
        },
      ];
      return specs;
    }

    // Mode A ('single-p1' or 'single-p2'): Two-Phone ergonomic two-thumb hold+steer layout!
    const player: 1 | 2 = this.mode === 'single-p2' ? 2 : 1;
    const color = player === 1 ? P1_COLOR : P2_COLOR;
    // Default: P1 sticks on left, buttons on right; P2 sticks on right, buttons on left
    const stickOnLeft = (player === 1) !== this.mirrored;
    const btnX = stickOnLeft ? 1685 : 235;
    const secX = stickOnLeft ? 1515 : 405;
    const tauntX = stickOnLeft ? 1375 : 545;

    return [
      {
        id: `p${player}-primary`,
        player,
        role: 'primary',
        x: btnX,
        y: 895,
        r: 70,
        label: 'GRAB',
        subLabel: 'HOLD',
        color,
      },
      {
        id: `p${player}-secondary`,
        player,
        role: 'secondary',
        x: secX,
        y: 915,
        r: 54,
        label: 'ACT',
        subLabel: player === 1 ? 'CHOP' : 'BELL',
        color,
      },
      {
        id: `p${player}-taunt`,
        player,
        role: 'taunt',
        x: tauntX,
        y: 928,
        r: 40,
        label: 'CHEER',
        color,
      },
    ];
  }

  private getJoystickZone(player: 1 | 2): { x: number; y: number; w: number; h: number; defaultX: number; defaultY: number } {
    if (this.mode === 'split-tabletop') {
      if (player === 1) {
        return { x: 0, y: 650, w: 345, h: 350, defaultX: 190, defaultY: 858 };
      }
      return { x: 1575, y: 650, w: 345, h: 350, defaultX: 1730, defaultY: 858 };
    }

    const activePlayer: 1 | 2 = this.mode === 'single-p2' ? 2 : 1;
    if (player !== activePlayer) {
      return { x: -999, y: -999, w: 0, h: 0, defaultX: 0, defaultY: 0 };
    }
    const stickOnLeft = (player === 1) !== this.mirrored;
    return stickOnLeft
      ? { x: 0, y: 640, w: 660, h: 360, defaultX: 235, defaultY: 858 }
      : { x: 1260, y: 640, w: 660, h: 360, defaultX: 1685, defaultY: 858 };
  }

  public handlePointerDown(pointerId: number, x: number, y: number, pointerType: string): void {
    if (pointerType === 'touch') {
      this.touchDetected = true;
      if (this.mode === 'off' && this.autoEnableSplitOnTouch) {
        this.mode = 'split-tabletop';
      }
    } else if (pointerType === 'mouse') {
      this.touchDetected = false;
    }
    if (this.mode === 'off' || this.menusActive) return;

    const specs = this.getButtonSpecs();
    // Strict half-screen isolation in split-tabletop mode so fingers never steal partner buttons
    const halfRestricted = this.mode === 'split-tabletop';

    let hitSpec: ButtonSpec | null = null;
    let bestBtnDist = Infinity;
    for (const s of specs) {
      if (halfRestricted && ((s.player === 1 && x >= 960) || (s.player === 2 && x < 960))) {
        continue;
      }
      const d = Math.hypot(x - s.x, y - s.y);
      if (d <= s.r + 22 && d < bestBtnDist) {
        bestBtnDist = d;
        hitSpec = s;
      }
    }

    if (hitSpec) {
      if (hitSpec.toggleGrab) {
        if (hitSpec.player === 1) this.grabToggledP1 = !this.grabToggledP1;
        else this.grabToggledP2 = !this.grabToggledP2;
      }
      this.buttonPointerMap.set(hitSpec.id, pointerId);
      this.pointerOwners.set(pointerId, `btn:${hitSpec.id}`);
      return;
    }

    // Check Floating Virtual Joystick Zones
    const candidates: Array<{ player: 1 | 2; stick: StickTrackState; owner: string }> = [
      { player: 1, stick: this.stick1, owner: 'stick1' },
      { player: 2, stick: this.stick2, owner: 'stick2' },
    ];
    for (const c of candidates) {
      const zone = this.getJoystickZone(c.player);
      if (zone.w <= 0 || c.stick.pointerId !== null) continue;
      if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
        c.stick.pointerId = pointerId;
        c.stick.baseX = Math.max(96, Math.min(this.logicalWidth - 96, x));
        c.stick.baseY = Math.max(720, Math.min(this.logicalHeight - 86, y));
        c.stick.knobX = c.stick.baseX;
        c.stick.knobY = c.stick.baseY;
        c.stick.rawX = 0;
        c.stick.rawY = 0;
        this.pointerOwners.set(pointerId, c.owner);
        return;
      }
    }
  }

  public handlePointerMove(pointerId: number, x: number, y: number): void {
    const owner = this.pointerOwners.get(pointerId);
    if (!owner) return;
    const stick = owner === 'stick1' ? this.stick1 : owner === 'stick2' ? this.stick2 : null;
    if (!stick) return;

    const dx = x - stick.baseX;
    const dy = y - stick.baseY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_RADIUS);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;

    stick.knobX = stick.baseX + nx * clamped;
    stick.knobY = stick.baseY + ny * clamped;
    stick.rawX = (clamped / JOYSTICK_RADIUS) * nx;
    stick.rawY = (clamped / JOYSTICK_RADIUS) * ny;
  }

  public handlePointerUpOrCancel(pointerId: number): void {
    const owner = this.pointerOwners.get(pointerId);
    if (!owner) return;
    this.pointerOwners.delete(pointerId);

    if (owner === 'stick1' || owner === 'stick2') {
      const stick = owner === 'stick1' ? this.stick1 : this.stick2;
      const zone = this.getJoystickZone(owner === 'stick1' ? 1 : 2);
      stick.pointerId = null;
      stick.rawX = 0;
      stick.rawY = 0;
      stick.baseX = zone.defaultX || stick.defaultX;
      stick.baseY = zone.defaultY || stick.defaultY;
      stick.knobX = stick.baseX;
      stick.knobY = stick.baseY;
      return;
    }

    if (owner.startsWith('btn:')) {
      const btnId = owner.slice(4);
      if (this.buttonPointerMap.get(btnId) === pointerId) {
        this.buttonPointerMap.delete(btnId);
      }
    }
  }

  public reset(): void {
    this.pointerOwners.clear();
    this.buttonPointerMap.clear();
    this.grabToggledP1 = false;
    this.grabToggledP2 = false;
    const z1 = this.getJoystickZone(1);
    const z2 = this.getJoystickZone(2);
    for (const [stick, zone] of [
      [this.stick1, z1],
      [this.stick2, z2],
    ] as const) {
      stick.pointerId = null;
      stick.rawX = 0;
      stick.rawY = 0;
      stick.baseX = zone.defaultX || stick.defaultX;
      stick.baseY = zone.defaultY || stick.defaultY;
      stick.knobX = stick.baseX;
      stick.knobY = stick.baseY;
    }
  }

  public poll(ctx: InputPollContext): void {
    if (this.mode === 'off' || this.menusActive) return;

    const applyPlayerStick = (stick: StickTrackState, out: ProviderSample): void => {
      if (stick.pointerId === null) return;
      const curved = applyRadialDeadzone(stick.rawX, stick.rawY, TOUCH_DEADZONE);
      if (Math.hypot(curved.x, curved.y) > Math.hypot(out.moveX, out.moveY)) {
        out.moveX = curved.x;
        out.moveY = curved.y;
        out.rawX = stick.rawX;
        out.rawY = stick.rawY;
      }
    };

    if (this.mode === 'split-tabletop' || this.mode === 'single-p1') {
      applyPlayerStick(this.stick1, ctx.p1);
      const p1PrimaryHeld =
        this.mode === 'split-tabletop' && this.grabMode === 'tap-toggle'
          ? this.grabToggledP1
          : this.buttonPointerMap.has('p1-primary');
      if (p1PrimaryHeld) {
        ctx.p1.primaryPressed = true;
        ctx.p1.primaryValue = 1;
      }
      if (this.buttonPointerMap.has('p1-secondary')) ctx.p1.secondaryPressed = true;
      if (this.buttonPointerMap.has('p1-taunt')) ctx.p1.tauntPressed = true;
    }

    if (this.mode === 'split-tabletop' || this.mode === 'single-p2') {
      applyPlayerStick(this.stick2, ctx.p2);
      const p2PrimaryHeld =
        this.mode === 'split-tabletop' && this.grabMode === 'tap-toggle'
          ? this.grabToggledP2
          : this.buttonPointerMap.has('p2-primary');
      if (p2PrimaryHeld) {
        ctx.p2.primaryPressed = true;
        ctx.p2.primaryValue = 1;
      }
      if (this.buttonPointerMap.has('p2-secondary')) ctx.p2.secondaryPressed = true;
      if (this.buttonPointerMap.has('p2-taunt')) ctx.p2.tauntPressed = true;
    }
  }

  public getOverlayState(): TouchOverlayState {
    const isPortrait =
      typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false;
    const visible = this.mode !== 'off' && !this.menusActive;
    if (!visible) {
      return {
        visible: false,
        mode: this.mode,
        grabMode: this.grabMode,
        mirrored: this.mirrored,
        isPortrait,
        sticks: [],
        buttons: [],
      };
    }

    const sticks: TouchStickVisual[] = [];
    const buildStickVisual = (player: 1 | 2, st: StickTrackState): TouchStickVisual => {
      const zone = this.getJoystickZone(player);
      const bx = st.pointerId !== null ? st.baseX : zone.defaultX;
      const by = st.pointerId !== null ? st.baseY : zone.defaultY;
      const kx = st.pointerId !== null ? st.knobX : zone.defaultX;
      const ky = st.pointerId !== null ? st.knobY : zone.defaultY;
      return {
        player,
        active: st.pointerId !== null,
        baseX: bx,
        baseY: by,
        knobX: kx,
        knobY: ky,
        radius: JOYSTICK_RADIUS,
        color: player === 1 ? P1_COLOR : P2_COLOR,
        label: player === 1 ? 'L-HAND' : 'R-HAND',
      };
    };

    if (this.mode === 'split-tabletop' || this.mode === 'single-p1') {
      sticks.push(buildStickVisual(1, this.stick1));
    }
    if (this.mode === 'split-tabletop' || this.mode === 'single-p2') {
      sticks.push(buildStickVisual(2, this.stick2));
    }

    const buttons: TouchButtonVisual[] = this.getButtonSpecs().map((spec) => ({
      id: spec.id,
      player: spec.player,
      role: spec.role,
      x: spec.x,
      y: spec.y,
      r: spec.r,
      label: spec.label,
      subLabel: spec.subLabel,
      pressed: this.buttonPointerMap.has(spec.id),
      toggled:
        spec.toggleGrab &&
        ((spec.player === 1 && this.grabToggledP1) || (spec.player === 2 && this.grabToggledP2)),
      color: spec.color,
    }));

    return {
      visible,
      mode: this.mode,
      grabMode: this.grabMode,
      mirrored: this.mirrored,
      isPortrait,
      sticks,
      buttons,
    };
  }
}
