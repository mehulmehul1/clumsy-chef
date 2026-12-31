// Adapted from Clumsy Chef, src/net/NetProtocol.ts @ b74d307
const RAT_EMOTES = [
  { id: 1, label: "PASS IT!", color: "#00E5FF" },
  { id: 2, label: "FIRE!!", color: "#F97316" },
  { id: 3, label: "MY BAD!", color: "#FB7185" },
  { id: 4, label: "HIGH-FIVE!", color: "#FACC15" }
];
const NET_HAND_PACKET_BYTES = 12;
function encodeNetHandInput(input, leftStickSteerOverride = false, handRole = 2) {
  const buf = new ArrayBuffer(NET_HAND_PACKET_BYTES);
  const view = new DataView(buf);
  view.setUint32(0, input.seq >>> 0, true);
  view.setInt16(4, Math.round(Math.max(-1, Math.min(1, input.stickX)) * 32767), true);
  view.setInt16(6, Math.round(Math.max(-1, Math.min(1, input.stickY)) * 32767), true);
  let mask = 0;
  if (input.grabHeld) mask |= 1 << 0;
  if (input.actionPressed) mask |= 1 << 1;
  if (input.cheerPressed) mask |= 1 << 2;
  if (input.pausePressed) mask |= 1 << 3;
  view.setUint16(8, mask, true);
  view.setUint8(10, Math.max(0, Math.min(255, input.emoteId ?? 0)));
  view.setUint8(11, (leftStickSteerOverride ? 1 : 0) | (handRole === 1 ? 2 : 0));
  return buf;
}
function decodeNetHandInput(buf) {
  const view = new DataView(buf);
  const mask = view.getUint16(8, true);
  const flags = view.getUint8(11);
  return {
    seq: view.getUint32(0, true),
    stickX: view.getInt16(4, true) / 32767,
    stickY: view.getInt16(6, true) / 32767,
    grabHeld: (mask & 1 << 0) !== 0,
    actionPressed: (mask & 1 << 1) !== 0,
    cheerPressed: (mask & 1 << 2) !== 0,
    pausePressed: (mask & 1 << 3) !== 0,
    emoteId: view.getUint8(10),
    leftStickSteerOverride: (flags & 1) !== 0,
    handRole: (flags & 2) !== 0 ? 1 : 2
  };
}
export {
  NET_HAND_PACKET_BYTES,
  RAT_EMOTES,
  decodeNetHandInput,
  encodeNetHandInput
};
