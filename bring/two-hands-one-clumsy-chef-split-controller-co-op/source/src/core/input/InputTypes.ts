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

export type TouchPlayMode = 'off' | 'split-tabletop' | 'single-p1' | 'single-p2';
export type TouchGrabMode = 'tap-toggle' | 'trigger-claw';

export interface TouchStickVisual {
  player: 1 | 2;
  active: boolean;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  radius: number;
  color: string;
  label: string;
}

export interface TouchButtonVisual {
  id: string;
  player: 1 | 2;
  role: 'primary' | 'secondary' | 'taunt';
  x: number;
  y: number;
  r: number;
  label: string;
  subLabel?: string;
  pressed: boolean;
  toggled?: boolean;
  color: string;
}

export interface TouchOverlayState {
  visible: boolean;
  mode: TouchPlayMode;
  grabMode: TouchGrabMode;
  mirrored: boolean;
  isPortrait: boolean;
  sticks: TouchStickVisual[];
  buttons: TouchButtonVisual[];
}

/**
 * Compact 12-byte wire representation for Sprint 3 WebRTC Guest->Host & QR Phone-as-Controller input.
 */
export interface NetHandInput {
  seq: number;
  stickX: number;
  stickY: number;
  grabHeld: boolean;
  actionPressed: boolean;
  cheerPressed: boolean;
  pausePressed: boolean;
  emoteId?: number;
}

export interface ProviderSample {
  moveX: number;
  moveY: number;
  rawX: number;
  rawY: number;
  primaryPressed: boolean;
  primaryValue: number;
  secondaryPressed: boolean;
  tauntPressed: boolean;
}

export interface InputPollContext {
  dt: number;
  p1: ProviderSample;
  p2: ProviderSample;
}

/**
 * Unified input provider contract feeding Player 1 & Player 2 virtual channels
 * without changing downstream gameplay or physics consumers.
 */
export interface InputProvider {
  readonly id: string;
  poll(ctx: InputPollContext): void;
  reset?(): void;
  destroy?(): void;
}

export function createEmptySample(): ProviderSample {
  return {
    moveX: 0,
    moveY: 0,
    rawX: 0,
    rawY: 0,
    primaryPressed: false,
    primaryValue: 0,
    secondaryPressed: false,
    tauntPressed: false,
  };
}

/**
 * Shared radial deadzone + pow(norm, 1.85) precision response curve used consistently
 * by both analog thumbsticks and floating virtual touch joysticks.
 */
export function applyRadialDeadzone(
  x: number,
  y: number,
  deadzone = 0.24
): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) {
    return { x: 0, y: 0 };
  }
  const normalized = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const curved = Math.pow(normalized, 1.85);
  const invMag = 1 / mag;
  return {
    x: x * invMag * curved,
    y: y * invMag * curved,
  };
}
