// Adapted from Clumsy Chef, src/core/InputManager.ts @ b74d307
import { prefs } from "../prefs.js";
import {
  applyRadialDeadzone,
  createEmptySample
} from "./input/InputTypes.js";
import { TouchSplitProvider } from "./input/TouchSplitProvider.js";
const RADIAL_DEADZONE = 0.24;
const TRIGGER_THRESHOLD = 0.25;
const NAV_AXIS_THRESHOLD = 0.56;
const NAV_REPEAT_INITIAL = 0.34;
const NAV_REPEAT_RATE = 0.16;
const P2_AXIS_CAL_STORAGE_KEY = "onepad_p2_axis_cal_v1";
const OPPOSING_DIRECTION_KEYS = {
  KeyW: "KeyS",
  KeyS: "KeyW",
  KeyA: "KeyD",
  KeyD: "KeyA",
  ArrowUp: "ArrowDown",
  ArrowDown: "ArrowUp",
  ArrowLeft: "ArrowRight",
  ArrowRight: "ArrowLeft"
};
const MODIFIER_RESET_CODES = /* @__PURE__ */ new Set([
  "MetaLeft",
  "MetaRight",
  "AltLeft",
  "AltRight",
  "ControlLeft",
  "ControlRight"
]);
function createButtonState() {
  return { pressed: false, justPressed: false, justReleased: false };
}
function createPlayerInput() {
  return {
    moveX: 0,
    moveY: 0,
    rawX: 0,
    rawY: 0,
    primary: createButtonState(),
    primaryValue: 0,
    secondary: createButtonState(),
    taunt: createButtonState()
  };
}
function updateButton(state, isNowPressed) {
  state.justPressed = isNowPressed && !state.pressed;
  state.justReleased = !isNowPressed && state.pressed;
  state.pressed = isNowPressed;
}
function parseControllerInfo(gamepad) {
  const raw = gamepad.id || "Standard Gamepad";
  const lower = raw.toLowerCase();
  if (lower.includes("dualsense") || lower.includes("054c") || lower.includes("dualshock") || lower.includes("playstation") || lower.includes("sony") || lower.includes("wireless controller")) {
    const label = lower.includes("dualsense") ? "DualSense Controller" : lower.includes("dualshock") ? "DualShock 4 Controller" : "PlayStation Controller";
    return { name: label, brand: "playstation" };
  }
  if (lower.includes("xbox") || lower.includes("045e") || lower.includes("xinput") || lower.includes("microsoft")) {
    const label = lower.includes("series") ? "Xbox Series Controller" : lower.includes("360") ? "Xbox 360 Controller" : "Xbox Wireless Controller";
    return { name: label, brand: "xbox" };
  }
  if (lower.includes("nintendo") || lower.includes("057e") || lower.includes("pro controller") || lower.includes("joy-con") || lower.includes("switch")) {
    return { name: "Switch Pro Controller", brand: "switch" };
  }
  const cleaned = raw.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const truncated = cleaned.length > 28 ? `${cleaned.slice(0, 26)}…` : cleaned || "USB Gamepad";
  return { name: truncated, brand: "generic" };
}
class InputManager {
  p1 = createPlayerInput();
  p2 = createPlayerInput();
  system = {
    pause: createButtonState(),
    mute: createButtonState(),
    tutorial: createButtonState(),
    space: createButtonState(),
    enter: createButtonState(),
    toggle3D: createButtonState(),
    navLeft: false,
    navRight: false,
    navUp: false,
    navDown: false
  };
  pointer = {
    x: 960,
    y: 540,
    isDown: false,
    justPressed: false,
    justReleased: false,
    isInside: false
  };
  status = {
    connected: false,
    name: "",
    brand: "none",
    keyboardActive: false,
    anyInputSeen: false
  };
  keysDown = /* @__PURE__ */ new Set();
  activeGamepadIndex = null;
  activeGamepadId = "";
  onInteractCallback = null;
  // Smart Right-Stick axis mapping (handles non-standard DirectInput/macOS/Linux/generic pads)
  axisTracks = [];
  p2AxisX = 2;
  p2AxisY = 3;
  p2SignX = 1;
  p2SignY = 1;
  p2AxisXLocked = false;
  p2AxisYLocked = false;
  p2ManualCalibration = false;
  gamepadStickUnlocked = false;
  gamepadAgeSec = 0;
  pointerDownCurrent = false;
  pointerDownPrev = false;
  // Navigation repeat timers
  navHeldX = 0;
  navHeldY = 0;
  navTimerX = 0;
  navTimerY = 0;
  touch = new TouchSplitProvider();
  providers = [this.touch];
  onlineRole = "local";
  allowP2LeftStickSteer = false;
  remoteP1Input = null;
  remoteP2Input = null;
  canvas = null;
  logicalWidth = 1920;
  logicalHeight = 1080;
  lastPointerWasTouch = false;
  resetButtonState(state) {
    state.pressed = false;
    state.justPressed = false;
    state.justReleased = false;
  }
  resetTransientInputs(clearPointerInside = true) {
    this.keysDown.clear();
    for (const p of this.providers) {
      p.reset?.();
    }
    this.pointerDownCurrent = false;
    this.pointerDownPrev = false;
    this.pointer.isDown = false;
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    if (clearPointerInside) {
      this.pointer.isInside = false;
    }
    this.navHeldX = 0;
    this.navHeldY = 0;
    this.navTimerX = 0;
    this.navTimerY = 0;
    this.system.navLeft = false;
    this.system.navRight = false;
    this.system.navUp = false;
    this.system.navDown = false;
    this.resetButtonState(this.system.pause);
    this.resetButtonState(this.system.mute);
    this.resetButtonState(this.system.tutorial);
    this.resetButtonState(this.system.space);
    this.resetButtonState(this.system.enter);
    this.resetButtonState(this.system.toggle3D);
    for (const player of [this.p1, this.p2]) {
      player.moveX = 0;
      player.moveY = 0;
      player.rawX = 0;
      player.rawY = 0;
      player.primaryValue = 0;
      this.resetButtonState(player.primary);
      this.resetButtonState(player.secondary);
      this.resetButtonState(player.taunt);
    }
  }
  setLogicalSize(logicalWidth, logicalHeight) {
    if (logicalWidth > 0 && Number.isFinite(logicalWidth)) {
      this.logicalWidth = logicalWidth;
    }
    if (logicalHeight > 0 && Number.isFinite(logicalHeight)) {
      this.logicalHeight = logicalHeight;
    }
    this.touch.setLogicalSize(this.logicalWidth, this.logicalHeight);
  }
  registerProvider(provider) {
    if (!this.providers.some((p) => p.id === provider.id)) {
      this.providers.push(provider);
    }
  }
  setRemotePlayer1(netInput) {
    this.remoteP1Input = netInput;
  }
  setRemotePlayer2(netInput) {
    this.remoteP2Input = netInput;
  }
  setOnlineRole(role) {
    this.onlineRole = role;
    if (role !== "host-p1" && role !== "tv-host") {
      this.remoteP2Input = null;
    }
    if (role !== "tv-host") {
      this.remoteP1Input = null;
    }
    this.touch.autoEnableSplitOnTouch = role === "local" || role === "tv-host";
    if (role === "host-p1" || role === "qr-pad-p1") {
      if (this.touch.mode === "split-tabletop" || this.touch.mode === "single-p2") {
        this.touch.setMode("single-p1", false);
      }
    } else if (role === "guest-p2" || role === "qr-pad-p2") {
      if (this.touch.mode === "split-tabletop" || this.touch.mode === "single-p1") {
        this.touch.setMode("single-p2", false);
      }
    } else if (role === "local" && (this.touch.mode === "single-p1" || this.touch.mode === "single-p2")) {
      this.touch.setMode(this.touch.touchDetected ? "split-tabletop" : "off", false);
    }
  }
  setAllowP2LeftStickSteer(allow) {
    this.allowP2LeftStickSteer = allow;
  }
  setTouchMenusActive(active) {
    if (this.touch.menusActive !== active) {
      this.touch.menusActive = active;
      if (active) this.touch.reset();
    }
  }
  setTouchMode(mode, persist = true) {
    this.touch.setMode(mode, persist);
  }
  setTouchGrabMode(grabMode, persist = true) {
    this.touch.setGrabMode(grabMode, persist);
  }
  toggleTouchMirror(persist = true) {
    this.touch.toggleMirror(persist);
  }
  isTouchActive() {
    return this.touch.isActive();
  }
  getTouchOverlayState() {
    return this.touch.getOverlayState();
  }
  getActiveGamepad() {
    if (!navigator.getGamepads) {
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
    let fallback = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      if (gp.mapping === "standard") {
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
  readGamepadButton(gp, index) {
    if (!gp || index >= gp.buttons.length) {
      return { pressed: false, value: 0 };
    }
    const btn = gp.buttons[index];
    if (!btn) return { pressed: false, value: 0 };
    return {
      pressed: btn.pressed || btn.value > 0.5,
      value: typeof btn.value === "number" ? btn.value : btn.pressed ? 1 : 0
    };
  }
  safeAxis(gp, index) {
    if (!gp || index < 0 || index >= gp.axes.length) return 0;
    const v = gp.axes[index];
    if (!Number.isFinite(v) || Math.abs(v) > 1.15) return 0;
    return Math.max(-1, Math.min(1, v));
  }
  /**
   * Reads an analog stick axis while suppressing phantom/resting non-zero HID axes
   * (triggers resting at -1, virtual axes, unactivated gamepads, and resting stick drift).
   */
  safeStickAxis(gp, index) {
    if (!this.gamepadStickUnlocked) return 0;
    const v = this.safeAxis(gp, index);
    if (v === 0) return 0;
    const track = this.axisTracks[index];
    if (!track) return v;
    if (track.seenOutOfRange || track.isTriggerRest) return 0;
    if (!track.hasCentered && Math.abs(v - track.restValue) < 0.22) {
      return 0;
    }
    const adjusted = v - track.driftZero;
    return Math.max(-1, Math.min(1, adjusted));
  }
  resetAxisTrackingForGamepad(gp) {
    this.axisTracks = [];
    this.p2AxisX = 2;
    this.p2AxisY = 3;
    this.p2SignX = 1;
    this.p2SignY = 1;
    this.p2AxisXLocked = false;
    this.p2AxisYLocked = false;
    this.p2ManualCalibration = false;
    this.gamepadStickUnlocked = false;
    this.gamepadAgeSec = 0;
    this.activeGamepadId = gp ? gp.id || "gamepad" : "";
    if (!gp) return;
    try {
      const raw = prefs.getItem(P2_AXIS_CAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const saved = parsed[this.activeGamepadId];
        if (saved && typeof saved.axisX === "number" && typeof saved.axisY === "number" && saved.axisX >= 0 && saved.axisX < gp.axes.length && saved.axisY >= 0 && saved.axisY < gp.axes.length && saved.axisX !== saved.axisY) {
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
    }
  }
  updateAxisTrackingAndResolveP2(gp, triggersPressed, dt, anyButtonPressed) {
    if (!gp) {
      if (this.activeGamepadId !== "") {
        this.resetAxisTrackingForGamepad(null);
      }
      return;
    }
    const gpId = gp.id || "gamepad";
    const isXbox = this.status.brand === "xbox";
    const isNonStandard = gp.mapping !== "standard";
    if (gpId !== this.activeGamepadId || this.axisTracks.length !== gp.axes.length) {
      this.resetAxisTrackingForGamepad(gp);
      for (let i = 0; i < gp.axes.length; i++) {
        const v = Number.isFinite(gp.axes[i]) ? gp.axes[i] : 0;
        const outOfRange = Math.abs(v) > 1.15;
        this.axisTracks.push({
          restValue: v,
          lastValue: v,
          steadySec: 0,
          driftZero: 0,
          hasCentered: !outOfRange && Math.abs(v) <= 0.16,
          seenOutOfRange: outOfRange,
          isTriggerRest: !outOfRange && Math.abs(v) > 0.78,
          movedWithoutTriggers: false
        });
      }
      if (!this.p2ManualCalibration && isNonStandard && isXbox && gp.axes.length >= 5) {
        const ax2Rest = this.axisTracks[2]?.restValue ?? 0;
        const ax5Rest = this.axisTracks[5]?.restValue ?? 0;
        if (gp.axes.length >= 6 && ax2Rest < -0.75 && ax5Rest < -0.75) {
          this.p2AxisX = 3;
          this.p2AxisY = 4;
        } else if (gp.axes.length === 5 && Math.abs(ax2Rest) < 0.25) {
          this.p2AxisX = 4;
          this.p2AxisY = 3;
        }
      }
    }
    this.gamepadAgeSec += dt;
    if (anyButtonPressed) {
      this.gamepadStickUnlocked = true;
    }
    for (let i = 0; i < gp.axes.length; i++) {
      const v = Number.isFinite(gp.axes[i]) ? gp.axes[i] : 0;
      const track = this.axisTracks[i];
      if (!track) continue;
      if (Math.abs(v) > 1.15) {
        track.seenOutOfRange = true;
        track.steadySec = 0;
        track.lastValue = v;
        continue;
      }
      const delta = Math.abs(v - track.lastValue);
      if (delta < 0.016 && !anyButtonPressed) {
        track.steadySec += dt;
      } else {
        track.steadySec = 0;
      }
      track.lastValue = v;
      if (!this.gamepadStickUnlocked && this.gamepadAgeSec > 0.15 && !track.isTriggerRest && Math.abs(v - track.restValue) > 0.34) {
        this.gamepadStickUnlocked = true;
      }
      if (!track.hasCentered && track.steadySec > 0.18 && Math.abs(v) > 0.78) {
        track.isTriggerRest = true;
      } else if (Math.abs(v) <= 0.16) {
        track.hasCentered = true;
        track.isTriggerRest = false;
        track.driftZero = 0;
      }
      if (track.steadySec > 0.55 && Math.abs(v) > 0.18 && Math.abs(v) <= 0.36 && !track.isTriggerRest) {
        track.driftZero = v;
      } else if (Math.abs(v - track.driftZero) > 0.14) {
        track.driftZero = 0;
      }
      if (!track.seenOutOfRange && !track.isTriggerRest && !triggersPressed && Math.abs(v - track.driftZero) > 0.28) {
        track.movedWithoutTriggers = true;
      }
    }
    if (this.p2ManualCalibration || gp.axes.length <= 4) {
      return;
    }
    const isCenteredCandidate = (idx) => {
      if (idx < 2 || idx >= gp.axes.length) return false;
      const t = this.axisTracks[idx];
      return Boolean(t && !t.seenOutOfRange && !t.isTriggerRest);
    };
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
    if (!this.p2AxisXLocked && isCenteredCandidate(this.p2AxisX) && !triggersPressed && Math.abs(this.safeAxis(gp, this.p2AxisX)) > 0.28) {
      this.p2AxisXLocked = true;
    }
    if (!this.p2AxisYLocked && isCenteredCandidate(this.p2AxisY) && !triggersPressed && Math.abs(this.safeAxis(gp, this.p2AxisY)) > 0.28) {
      this.p2AxisYLocked = true;
    }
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
  detectStrongestRightAxis(excludeIndex) {
    const gp = this.getActiveGamepad();
    if (!gp || gp.axes.length <= 2) return null;
    let bestIndex = -1;
    let bestDelta = 0.52;
    let bestSign = 1;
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
  setRightStickMapping(axisX, signX, axisY, signY) {
    this.p2AxisX = axisX;
    this.p2SignX = signX;
    this.p2AxisY = axisY;
    this.p2SignY = signY;
    this.p2AxisXLocked = true;
    this.p2AxisYLocked = true;
    this.p2ManualCalibration = true;
    if (!this.activeGamepadId) return;
    try {
      const raw = prefs.getItem(P2_AXIS_CAL_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[this.activeGamepadId] = { axisX, signX, axisY, signY };
      prefs.setItem(P2_AXIS_CAL_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
    }
  }
  resetRightStickMapping() {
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
        const raw = prefs.getItem(P2_AXIS_CAL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          delete parsed[this.activeGamepadId];
          prefs.setItem(P2_AXIS_CAL_STORAGE_KEY, JSON.stringify(parsed));
        }
      } catch {
      }
    }
    if (gp) {
      this.activeGamepadId = "";
      this.updateAxisTrackingAndResolveP2(gp, false, 0, false);
    }
  }
  getRightStickMappingInfo() {
    const gp = this.getActiveGamepad();
    return {
      axisX: this.p2AxisX,
      signX: this.p2SignX,
      axisY: this.p2AxisY,
      signY: this.p2SignY,
      axisCount: gp ? gp.axes.length : 0,
      manual: this.p2ManualCalibration
    };
  }
  getButtonLabels() {
    if(!this.status.connected) return {p1Primary:"E",p1Secondary:"Q",p1Taunt:"1",p2Primary:"Enter",p2Secondary:"K",p2Taunt:"0",bothPrimary:"E + Enter"};
    if (this.status.brand === "playstation") {
      return {
        p1Primary: "L2",
        p1Secondary: "L1",
        p1Taunt: "D-Up",
        p2Primary: "R2",
        p2Secondary: "R1",
        p2Taunt: "Cross",
        bothPrimary: "L2 + R2"
      };
    }
    if (this.status.brand === "switch") {
      return {
        p1Primary: "ZL",
        p1Secondary: "L",
        p1Taunt: "D-Up",
        p2Primary: "ZR",
        p2Secondary: "R",
        p2Taunt: "B",
        bothPrimary: "ZL + ZR"
      };
    }
    return {
      p1Primary: "LT",
      p1Secondary: "LB",
      p1Taunt: "D-Up",
      p2Primary: "RT",
      p2Secondary: "RB",
      p2Taunt: "A",
      bothPrimary: "LT + RT"
    };
  }
  readXboxNonStandardTriggers(gp) {
    if (!gp || gp.mapping === "standard" || this.status.brand !== "xbox") {
      return { lt: 0, rt: 0 };
    }
    if (gp.axes.length >= 6 && this.axisTracks[2]?.isTriggerRest && this.axisTracks[5]?.isTriggerRest && this.p2AxisX !== 2 && this.p2AxisY !== 2 && this.p2AxisX !== 5 && this.p2AxisY !== 5) {
      const lt = Math.max(0, Math.min(1, (this.safeAxis(gp, 2) + 1) * 0.5));
      const rt = Math.max(0, Math.min(1, (this.safeAxis(gp, 5) + 1) * 0.5));
      return { lt, rt };
    }
    if (gp.axes.length >= 6 && this.axisTracks[4]?.isTriggerRest && this.axisTracks[5]?.isTriggerRest && this.p2AxisX !== 4 && this.p2AxisY !== 4 && this.p2AxisX !== 5 && this.p2AxisY !== 5) {
      const lt = Math.max(0, Math.min(1, (this.safeAxis(gp, 4) + 1) * 0.5));
      const rt = Math.max(0, Math.min(1, (this.safeAxis(gp, 5) + 1) * 0.5));
      return { lt, rt };
    }
    if (gp.axes.length >= 5 && this.p2AxisX !== 2 && this.p2AxisY !== 2 && !this.axisTracks[2]?.seenOutOfRange && !this.axisTracks[2]?.isTriggerRest) {
      const z = this.safeAxis(gp, 2);
      return {
        lt: Math.max(0, z),
        rt: Math.max(0, -z)
      };
    }
    return { lt: 0, rt: 0 };
  }
  update(dt) {
    const gp = this.getActiveGamepad();
    if (gp) {
      const info = parseControllerInfo(gp);
      this.status.connected = true;
      this.status.name = info.name;
      this.status.brand = info.brand;
    } else {
      this.status.connected = false;
      this.status.name = "";
      this.status.brand = "none";
    }
    const isNonStandardXbox = Boolean(gp && gp.mapping !== "standard" && this.status.brand === "xbox");
    const isLegacyXboxBtnLayout = Boolean(isNonStandardXbox && gp && gp.buttons.length <= 12);
    const gpL2Early = isLegacyXboxBtnLayout ? { pressed: false, value: 0 } : this.readGamepadButton(gp, 6);
    const gpR2Early = isLegacyXboxBtnLayout ? { pressed: false, value: 0 } : this.readGamepadButton(gp, 7);
    const triggersPressed = gpL2Early.value > TRIGGER_THRESHOLD || gpR2Early.value > TRIGGER_THRESHOLD;
    const anyButtonPressed = Boolean(
      gp && gp.buttons.some((b) => Boolean(b && (b.pressed || b.value > 0.5)))
    );
    this.updateAxisTrackingAndResolveP2(gp, triggersPressed, dt, anyButtonPressed);
    const xboxAxisTriggers = this.readXboxNonStandardTriggers(gp);
    const gpP1RawX = this.safeStickAxis(gp, 0);
    const gpP1RawY = this.safeStickAxis(gp, 1);
    const gpP2RawX = this.safeStickAxis(gp, this.p2AxisX) * this.p2SignX;
    const gpP2RawY = this.safeStickAxis(gp, this.p2AxisY) * this.p2SignY;
    const gpP1Stick = applyRadialDeadzone(gpP1RawX, gpP1RawY, RADIAL_DEADZONE);
    const gpP2Stick = applyRadialDeadzone(gpP2RawX, gpP2RawY, RADIAL_DEADZONE);
    const pollCtx = {
      dt,
      p1: createEmptySample(),
      p2: createEmptySample()
    };
    for (const provider of this.providers) {
      provider.poll(pollCtx);
    }
    let kbP1X = (this.keysDown.has("KeyD") ? 1 : 0) - (this.keysDown.has("KeyA") ? 1 : 0);
    let kbP1Y = (this.keysDown.has("KeyS") ? 1 : 0) - (this.keysDown.has("KeyW") ? 1 : 0);
    if (kbP1X !== 0 && kbP1Y !== 0) {
      const inv = Math.SQRT1_2;
      kbP1X *= inv;
      kbP1Y *= inv;
    }
    let kbP2X = (this.keysDown.has("ArrowRight") ? 1 : 0) - (this.keysDown.has("ArrowLeft") ? 1 : 0);
    let kbP2Y = (this.keysDown.has("ArrowDown") ? 1 : 0) - (this.keysDown.has("ArrowUp") ? 1 : 0);
    if (kbP2X !== 0 && kbP2Y !== 0) {
      const inv = Math.SQRT1_2;
      kbP2X *= inv;
      kbP2Y *= inv;
    }
    const localP1X = Math.max(-1, Math.min(1, gpP1Stick.x + kbP1X + pollCtx.p1.moveX));
    const localP1Y = Math.max(-1, Math.min(1, gpP1Stick.y + kbP1Y + pollCtx.p1.moveY));
    const localP1Mag = Math.hypot(localP1X, localP1Y);
    const l1MoveX = localP1Mag > 1 ? localP1X / localP1Mag : localP1X;
    const l1MoveY = localP1Mag > 1 ? localP1Y / localP1Mag : localP1Y;
    const l1RawX = Math.max(-1, Math.min(1, gpP1RawX + kbP1X + pollCtx.p1.rawX));
    const l1RawY = Math.max(-1, Math.min(1, gpP1RawY + kbP1Y + pollCtx.p1.rawY));
    const p2LeftSteer = this.onlineRole === "guest-p2" && this.allowP2LeftStickSteer;
    const extraSteerX = p2LeftSteer ? l1MoveX : 0;
    const extraSteerY = p2LeftSteer ? l1MoveY : 0;
    const localP2X = Math.max(-1, Math.min(1, gpP2Stick.x + kbP2X + pollCtx.p2.moveX + extraSteerX));
    const localP2Y = Math.max(-1, Math.min(1, gpP2Stick.y + kbP2Y + pollCtx.p2.moveY + extraSteerY));
    const localP2Mag = Math.hypot(localP2X, localP2Y);
    const l2MoveX = localP2Mag > 1 ? localP2X / localP2Mag : localP2X;
    const l2MoveY = localP2Mag > 1 ? localP2Y / localP2Mag : localP2Y;
    const l2RawX = Math.max(-1, Math.min(1, gpP2RawX + kbP2X + pollCtx.p2.rawX + (p2LeftSteer ? l1RawX : 0)));
    const l2RawY = Math.max(-1, Math.min(1, gpP2RawY + kbP2Y + pollCtx.p2.rawY + (p2LeftSteer ? l1RawY : 0)));
    const gpL2 = isLegacyXboxBtnLayout ? { pressed: xboxAxisTriggers.lt > TRIGGER_THRESHOLD, value: xboxAxisTriggers.lt } : this.readGamepadButton(gp, 6);
    const kbL2 = this.keysDown.has("ShiftLeft") || this.keysDown.has("KeyE") || this.keysDown.has("Space") || this.keysDown.has("KeyF") || this.keysDown.has("KeyC") || this.pointer.isInside && this.pointer.isDown && !this.lastPointerWasTouch;
    const l1PrimaryVal = Math.max(gpL2.value, xboxAxisTriggers.lt, kbL2 ? 1 : 0, pollCtx.p1.primaryValue);
    const l1PrimaryPressed = l1PrimaryVal > TRIGGER_THRESHOLD || pollCtx.p1.primaryPressed;
    const gpL1 = this.readGamepadButton(gp, 4);
    const kbL1 = this.keysDown.has("KeyQ") || this.keysDown.has("KeyR") || this.keysDown.has("KeyX") || this.keysDown.has("KeyV");
    const l1SecondaryPressed = gpL1.pressed || kbL1 || pollCtx.p1.secondaryPressed;
    const dpadAxisY = isNonStandardXbox && gp && gp.axes.length >= 8 && this.p2AxisX !== 7 && this.p2AxisY !== 7 ? this.safeAxis(gp, 7) : 0;
    const dpadAxisX = isNonStandardXbox && gp && gp.axes.length >= 8 && this.p2AxisX !== 6 && this.p2AxisY !== 6 ? this.safeAxis(gp, 6) : 0;
    const gpP1Taunt = this.readGamepadButton(gp, 12).pressed || dpadAxisY < -0.5;
    const kbP1Taunt = this.keysDown.has("Digit1");
    const l1TauntPressed = gpP1Taunt || kbP1Taunt || pollCtx.p1.tauntPressed;
    const gpR2 = isLegacyXboxBtnLayout ? { pressed: xboxAxisTriggers.rt > TRIGGER_THRESHOLD, value: xboxAxisTriggers.rt } : this.readGamepadButton(gp, 7);
    const kbR2 = this.keysDown.has("Enter") || this.keysDown.has("Slash") || this.keysDown.has("ShiftRight") || this.keysDown.has("KeyL") || this.keysDown.has("Numpad0") || this.keysDown.has("NumpadEnter");
    const l2PrimaryVal = Math.max(gpR2.value, xboxAxisTriggers.rt, kbR2 ? 1 : 0, pollCtx.p2.primaryValue);
    const l2PrimaryPressed = l2PrimaryVal > TRIGGER_THRESHOLD || pollCtx.p2.primaryPressed;
    const gpR1 = this.readGamepadButton(gp, 5);
    const kbR1 = this.keysDown.has("Period") || this.keysDown.has("KeyO") || this.keysDown.has("KeyK") || this.keysDown.has("Quote") || this.keysDown.has("NumpadDecimal");
    const l2SecondaryPressed = gpR1.pressed || kbR1 || pollCtx.p2.secondaryPressed;
    const gpP2Taunt = this.readGamepadButton(gp, 0);
    const kbP2Taunt = this.keysDown.has("Digit0");
    const l2TauntPressed = gpP2Taunt.pressed || kbP2Taunt || pollCtx.p2.tauntPressed;
    const decodeNet = (r) => {
      if (!r) return null;
      const c = applyRadialDeadzone(r.stickX, r.stickY, 0.14);
      return {
        moveX: c.x,
        moveY: c.y,
        rawX: r.stickX,
        rawY: r.stickY,
        primaryVal: r.grabHeld ? 1 : 0,
        primaryPressed: r.grabHeld,
        secondaryPressed: r.actionPressed,
        tauntPressed: r.cheerPressed
      };
    };
    const r1 = decodeNet(this.remoteP1Input);
    const r2 = decodeNet(this.remoteP2Input);
    if (this.onlineRole === "guest-p2" || this.onlineRole === "qr-pad-p2") {
      this.p1.moveX = 0;
      this.p1.moveY = 0;
      this.p1.rawX = 0;
      this.p1.rawY = 0;
      this.p1.primaryValue = 0;
      updateButton(this.p1.primary, false);
      updateButton(this.p1.secondary, false);
      updateButton(this.p1.taunt, false);
    } else if (this.onlineRole === "tv-host" && r1) {
      this.p1.moveX = r1.moveX;
      this.p1.moveY = r1.moveY;
      this.p1.rawX = r1.rawX;
      this.p1.rawY = r1.rawY;
      this.p1.primaryValue = r1.primaryVal;
      updateButton(this.p1.primary, r1.primaryPressed);
      updateButton(this.p1.secondary, r1.secondaryPressed);
      updateButton(this.p1.taunt, r1.tauntPressed);
    } else {
      this.p1.moveX = l1MoveX;
      this.p1.moveY = l1MoveY;
      this.p1.rawX = l1RawX;
      this.p1.rawY = l1RawY;
      this.p1.primaryValue = l1PrimaryVal;
      updateButton(this.p1.primary, l1PrimaryPressed);
      updateButton(this.p1.secondary, l1SecondaryPressed);
      updateButton(this.p1.taunt, l1TauntPressed);
    }
    if (this.onlineRole === "host-p1" || this.onlineRole === "tv-host") {
      if (r2) {
        this.p2.moveX = r2.moveX;
        this.p2.moveY = r2.moveY;
        this.p2.rawX = r2.rawX;
        this.p2.rawY = r2.rawY;
        this.p2.primaryValue = r2.primaryVal;
        updateButton(this.p2.primary, r2.primaryPressed);
        updateButton(this.p2.secondary, r2.secondaryPressed);
        updateButton(this.p2.taunt, r2.tauntPressed);
      } else {
        this.p2.moveX = 0;
        this.p2.moveY = 0;
        this.p2.rawX = 0;
        this.p2.rawY = 0;
        this.p2.primaryValue = 0;
        updateButton(this.p2.primary, false);
        updateButton(this.p2.secondary, false);
        updateButton(this.p2.taunt, false);
      }
    } else if (this.onlineRole === "qr-pad-p1") {
      this.p2.moveX = 0;
      this.p2.moveY = 0;
      this.p2.rawX = 0;
      this.p2.rawY = 0;
      this.p2.primaryValue = 0;
      updateButton(this.p2.primary, false);
      updateButton(this.p2.secondary, false);
      updateButton(this.p2.taunt, false);
    } else {
      this.p2.moveX = l2MoveX;
      this.p2.moveY = l2MoveY;
      this.p2.rawX = l2RawX;
      this.p2.rawY = l2RawY;
      this.p2.primaryValue = l2PrimaryVal;
      updateButton(this.p2.primary, l2PrimaryPressed);
      updateButton(this.p2.secondary, l2SecondaryPressed);
      updateButton(this.p2.taunt, l2TauntPressed);
    }
    const gpStart = this.readGamepadButton(gp, 9).pressed || isLegacyXboxBtnLayout && this.readGamepadButton(gp, 7).pressed;
    updateButton(this.system.pause, gpStart || this.keysDown.has("Escape"));
    updateButton(this.system.mute, this.keysDown.has("KeyM"));
    updateButton(this.system.tutorial, this.keysDown.has("KeyT"));
    updateButton(this.system.space, this.keysDown.has("Space"));
    updateButton(this.system.enter, this.keysDown.has("Enter"));
    updateButton(this.system.toggle3D, this.keysDown.has("F2"));
    if (gp && (this.p1.primary.justPressed || this.p1.secondary.justPressed || this.p1.taunt.justPressed || this.p2.primary.justPressed || this.p2.secondary.justPressed || this.p2.taunt.justPressed || this.system.pause.justPressed)) {
      this.status.anyInputSeen = true;
      this.onInteractCallback?.();
    }
    const dpadLeft = this.readGamepadButton(gp, 14).pressed || dpadAxisX < -0.5;
    const dpadRight = this.readGamepadButton(gp, 15).pressed || dpadAxisX > 0.5;
    const dpadUp = this.readGamepadButton(gp, 12).pressed || dpadAxisY < -0.5;
    const dpadDown = this.readGamepadButton(gp, 13).pressed || dpadAxisY > 0.5;
    const rawNavX = (this.p1.moveX > NAV_AXIS_THRESHOLD || this.p2.moveX > NAV_AXIS_THRESHOLD || dpadRight ? 1 : 0) - (this.p1.moveX < -NAV_AXIS_THRESHOLD || this.p2.moveX < -NAV_AXIS_THRESHOLD || dpadLeft ? 1 : 0);
    const rawNavY = (this.p1.moveY > NAV_AXIS_THRESHOLD || this.p2.moveY > NAV_AXIS_THRESHOLD || dpadDown ? 1 : 0) - (this.p1.moveY < -NAV_AXIS_THRESHOLD || this.p2.moveY < -NAV_AXIS_THRESHOLD || dpadUp ? 1 : 0);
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
    this.pointer.justPressed = this.pointerDownCurrent && !this.pointerDownPrev;
    this.pointer.justReleased = !this.pointerDownCurrent && this.pointerDownPrev;
    this.pointer.isDown = this.pointerDownCurrent;
    this.pointerDownPrev = this.pointerDownCurrent;
  }
  lastContinuousRumbleMs = 0;
  rumble(intensity, duration, weak) {
    if (pointer.touch) haptic(intensity > 0.7 ? "heavy" : "light");
  }
  rumbleTick() {
    this.rumble(0.16, 15, 0.26);
  }
  /** Double happy haptic pulse on Alley-Oop catch or Order Served */
  rumbleDouble(strength = 0.42) {
    this.rumble(strength, 55, Math.min(1, strength * 1.1));
    setTimeout(() => {
      this.rumble(Math.min(1, strength * 1.15), 75, Math.min(1, strength * 1.2));
    }, 85);
  }
  /** Sharp punchy thump (120ms, strong) on Hand Slap or Rat Bonk */
  rumbleHeavy(strength = 0.88) {
    this.rumble(strength, 120, Math.min(1, strength * 0.95));
  }
  /** Continuous low-intensity rumble while spraying Fire Extinguisher or during Grease Fire */
  rumbleContinuous(intensity = 0.24) {
    const now = time.now * 1e3;
    if (now - this.lastContinuousRumbleMs < 95) return;
    this.lastContinuousRumbleMs = now;
    this.rumble(intensity * 0.72, 115, intensity);
  }
}
export {
  InputManager,
  TouchSplitProvider
};
