// Adapted from Clumsy Chef, src/core/input/InputTypes.ts @ b74d307
function createEmptySample() {
  return {
    moveX: 0,
    moveY: 0,
    rawX: 0,
    rawY: 0,
    primaryPressed: false,
    primaryValue: 0,
    secondaryPressed: false,
    tauntPressed: false
  };
}
function applyRadialDeadzone(x, y, deadzone = 0.24) {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) {
    return { x: 0, y: 0 };
  }
  const normalized = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const curved = Math.pow(normalized, 1.85);
  const invMag = 1 / mag;
  return {
    x: x * invMag * curved,
    y: y * invMag * curved
  };
}
export {
  applyRadialDeadzone,
  createEmptySample
};
