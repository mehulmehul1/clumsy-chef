// Adapted from Clumsy Chef, src/net/NetSnapshotSync.ts @ b74d307
function reconcileById(list, snapshot, apply, create) {
  const incoming = /* @__PURE__ */ new Map();
  let maxId = 0;
  for (const snap of snapshot) {
    incoming.set(snap.id, snap);
    if (snap.id > maxId) maxId = snap.id;
  }
  let removed = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!incoming.has(list[i].id)) {
      list.splice(i, 1);
      removed += 1;
    }
  }
  const existing = /* @__PURE__ */ new Map();
  for (const entity of list) existing.set(entity.id, entity);
  let added = 0;
  for (const [id, snap] of incoming) {
    const entity = existing.get(id);
    if (entity) {
      apply(entity, snap);
    } else {
      list.push(create(snap));
      added += 1;
    }
  }
  return { added, removed, maxId };
}
function clamp01(value) {
  if (Number.isNaN(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
const CHEF_SCREEN_IDS = {
  career_map: true,
  level_intro: true,
  playing: true,
  upgrade_draft: true,
  online_lobby: true,
  qr_controller: true,
  level_complete: true
};
function isChefScreenId(value) {
  return Object.prototype.hasOwnProperty.call(CHEF_SCREEN_IDS, value);
}
function isGuestPlayableScreen(value) {
  return isChefScreenId(value) && value === "playing";
}
export {
  clamp01,
  isChefScreenId,
  isGuestPlayableScreen,
  reconcileById
};
