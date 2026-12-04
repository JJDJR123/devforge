/** 关卡流程、掉落、背包、休息与存档。 */

import {
  BAG_CAPACITY,
  SAVE_KEY,
  SLOTS,
  getClass,
  type ClassId,
  type ColorId,
  type Equipped,
  type Item,
  type RunStatus,
  type StorageLike,
} from './types.ts';
import { createRunSeed } from './rng.ts';
import { restHeal } from './rules.ts';
import { makeItem, panelFromLoadout, sortBag, startingSet, type PlayerPanel } from './equipment.ts';
import { generateEncounter, rollDropPlan, type DropPlan, type Encounter } from './encounters.ts';
import { performPlayerAttack, selectTarget, startBattle, type BattleReason, type BattleState } from './battle.ts';

export { SAVE_KEY, BAG_CAPACITY };

export type RunStats = {
  actions: number;
  crits: number;
  damage: number;
  drops: number;
  retries: number;
};

export type RunState = {
  seed: string;
  classId: ClassId;
  className: string;
  startColor: ColorId;
  stage: number;
  wave: number;
  hp: number;
  equipped: Equipped;
  bag: Item[];
  status: RunStatus;
  startedAt: number;
  finishedAt?: number;
  stats: RunStats;
  restHealed: boolean;
  restAppliedHp: number | null;
  pendingLoot: Item | null;
  dropPlan: DropPlan | null;
  encounter: Encounter | null;
  battle: BattleState | null;
  waveStartHp: number;
  retryCount: number;
  itemSeq: number;
  error: string | null;
  defeatReason: BattleReason | null;
};

export function emptyStats(): RunStats {
  return { actions: 0, crits: 0, damage: 0, drops: 0, retries: 0 };
}

export function playerPanel(state: RunState): PlayerPanel {
  return panelFromLoadout(state.classId, state.equipped);
}

export function isBagFull(state: RunState): boolean {
  return state.bag.length >= BAG_CAPACITY;
}

export function canEquipLoot(state: RunState): boolean {
  return Boolean(state.pendingLoot) && !isBagFull(state);
}

export function canStoreLoot(state: RunState): boolean {
  return Boolean(state.pendingLoot) && !isBagFull(state);
}

export function createRun({
  classId,
  color,
  seed,
  startedAt,
}: {
  classId: ClassId;
  color: ColorId;
  seed?: string;
  startedAt?: number;
}): RunState {
  const character = getClass(classId);
  const runSeed = seed || createRunSeed();
  const equipped = startingSet(classId, color, `start-${runSeed}`);
  const panel = panelFromLoadout(classId, equipped);
  const state: RunState = {
    seed: runSeed,
    classId,
    className: character.name,
    startColor: color,
    stage: 1,
    wave: 1,
    hp: panel.hp,
    equipped,
    bag: [],
    status: 'map',
    startedAt: startedAt ?? Date.now(),
    stats: emptyStats(),
    restHealed: false,
    restAppliedHp: null,
    pendingLoot: null,
    dropPlan: null,
    encounter: null,
    battle: null,
    waveStartHp: panel.hp,
    retryCount: 0,
    itemSeq: 1,
    error: null,
    defeatReason: null,
  };
  return prepareWave(state);
}

export function prepareWave(state: RunState): RunState {
  const encounter = generateEncounter(state.seed, state.stage, state.wave);
  const dropPlan = rollDropPlan(state.seed, state.stage, state.wave, state.classId);
  return {
    ...state,
    status: 'map',
    encounter,
    dropPlan,
    pendingLoot: null,
    battle: null,
    restHealed: false,
    restAppliedHp: null,
    waveStartHp: state.hp,
    defeatReason: null,
  };
}

export function enterBattle(state: RunState): RunState {
  if (state.status === 'battle' && state.battle?.status === 'active') return state;
  if (!state.encounter) return { ...state, error: '没有可进入的战斗。' };
  const panel = playerPanel(state);
  const hp = Math.min(state.hp, panel.hp);
  const battle = startBattle(panel, state.encounter.monsters, hp, {
    seed: state.seed,
    stage: state.stage,
    wave: state.wave,
    retry: state.retryCount,
  });
  let next: RunState = {
    ...state,
    status: battle.status === 'defeat' ? 'defeat' : 'battle',
    hp: battle.player.hp,
    battle,
    defeatReason: battle.status === 'defeat' ? battle.reason ?? 'dead' : null,
    error: null,
  };
  if (battle.status === 'defeat') next = recordBattleStats(next, battle);
  return next;
}

export function chooseTarget(state: RunState, index: number): RunState {
  if (state.status !== 'battle' || !state.battle) return state;
  return { ...state, battle: selectTarget(state.battle, index) };
}

export function attack(state: RunState): RunState {
  if (state.status !== 'battle' || !state.battle || state.battle.status !== 'active') return state;
  const battle = performPlayerAttack(state.battle);
  const next: RunState = { ...state, battle, hp: battle.player.hp };
  if (battle.status === 'win') return handleVictory(recordBattleStats(next, battle));
  if (battle.status === 'defeat') {
    return {
      ...recordBattleStats(next, battle),
      status: 'defeat',
      defeatReason: battle.reason ?? 'dead',
    };
  }
  return next;
}

function recordBattleStats(state: RunState, battle: BattleState): RunState {
  return {
    ...state,
    stats: {
      ...state.stats,
      actions: state.stats.actions + battle.stats.playerActions + battle.stats.monsterActions,
      crits: state.stats.crits + battle.stats.crits,
      damage: state.stats.damage + battle.stats.damage,
    },
  };
}

function handleVictory(state: RunState): RunState {
  const plan = state.dropPlan;
  if (plan?.willDrop && plan.item) {
    return { ...state, status: 'loot', pendingLoot: plan.item, battle: state.battle, error: null };
  }
  return beginRestOrVictory(state);
}

export function discardPendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return state;
  return beginRestOrVictory({ ...state, pendingLoot: null });
}

export function storePendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return { ...state, error: '没有可存入的掉落。' };
  if (isBagFull(state)) return { ...state, error: '背包已满，必须先丢弃一件背包物品。' };
  const bag = sortBag([...state.bag, state.pendingLoot]);
  return beginRestOrVictory({
    ...state,
    bag,
    pendingLoot: null,
    stats: { ...state.stats, drops: state.stats.drops + 1 },
    error: null,
  });
}

export function equipPendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return { ...state, error: '没有可装备的掉落。' };
  if (isBagFull(state)) return { ...state, error: '背包已满，必须先丢弃一件背包物品。不能静默销毁旧装备。' };
  const loot = state.pendingLoot;
  const old = state.equipped[loot.slot];
  if (!old) return { ...state, error: '必须始终穿着三个部位的装备。' };
  const equipped: Equipped = { ...state.equipped, [loot.slot]: loot };
  const bag = sortBag([...state.bag, old]);
  const panel = panelFromLoadout(state.classId, equipped);
  const hp = Math.min(state.hp, panel.hp);
  return beginRestOrVictory({
    ...state,
    equipped,
    bag,
    hp,
    pendingLoot: null,
    stats: { ...state.stats, drops: state.stats.drops + 1 },
    error: null,
  });
}

export function discardBagItem(state: RunState, uid: string): RunState {
  const index = state.bag.findIndex((item) => item.uid === uid);
  if (index < 0) return { ...state, error: '找不到要丢弃的物品。' };
  const bag = sortBag(state.bag.filter((item) => item.uid !== uid));
  return { ...state, bag, error: null };
}

export function equipFromBag(state: RunState, uid: string): RunState {
  if (state.status !== 'rest' && state.status !== 'loot' && state.status !== 'map') {
    return { ...state, error: '现在不能换装。' };
  }
  const item = state.bag.find((bagItem) => bagItem.uid === uid);
  if (!item) return { ...state, error: '找不到要装备的物品。' };
  const old = state.equipped[item.slot];
  if (!old) return { ...state, error: '必须始终穿着三个部位的装备。' };
  const bag = sortBag([...state.bag.filter((bagItem) => bagItem.uid !== uid), old]);
  const equipped: Equipped = { ...state.equipped, [item.slot]: item };
  const panel = panelFromLoadout(state.classId, equipped);
  const hp = Math.min(state.hp, panel.hp);
  return { ...state, equipped, bag, hp, error: null };
}

function beginRestOrVictory(state: RunState): RunState {
  if (state.stage === 7 && state.wave === 3) {
    return {
      ...state,
      status: 'victory',
      pendingLoot: null,
      finishedAt: Date.now(),
      error: null,
    };
  }
  if (state.restHealed) {
    return { ...state, status: 'rest', pendingLoot: null, error: null };
  }
  const panel = playerPanel(state);
  const hp = restHeal(Math.min(state.hp, panel.hp), panel.hp);
  return {
    ...state,
    status: 'rest',
    pendingLoot: null,
    hp,
    restHealed: true,
    restAppliedHp: hp,
    error: null,
  };
}

export function continueFromRest(state: RunState): RunState {
  if (state.status !== 'rest') return state;
  let stage = state.stage;
  let wave = state.wave;
  if (wave < 3) wave += 1;
  else {
    stage += 1;
    wave = 1;
  }
  return prepareWave({
    ...state,
    stage,
    wave,
    retryCount: 0,
    error: null,
  });
}

export function retryDefeat(state: RunState): RunState {
  if (state.status !== 'defeat') return state;
  const panel = playerPanel(state);
  return {
    ...state,
    status: 'map',
    hp: panel.hp,
    battle: null,
    pendingLoot: null,
    waveStartHp: panel.hp,
    retryCount: state.retryCount + 1,
    stats: { ...state.stats, retries: state.stats.retries + 1 },
    error: null,
    defeatReason: null,
  };
}

export type SavedRun = {
  version: 1;
  seed: string;
  classId: ClassId;
  className: string;
  startColor: ColorId;
  stage: number;
  wave: number;
  hp: number;
  equipped: Equipped;
  bag: Item[];
  status: RunStatus;
  startedAt: number;
  finishedAt: number | null;
  stats: RunStats;
  restHealed: boolean;
  restAppliedHp: number | null;
  pendingLoot: Item | null;
  dropPlan: DropPlan | null;
  encounter: Encounter | null;
  waveStartHp: number;
  retryCount: number;
  itemSeq: number;
  defeatReason: BattleReason | null;
};

export function serializableState(state: RunState): SavedRun {
  return {
    version: 1,
    seed: state.seed,
    classId: state.classId,
    className: state.className,
    startColor: state.startColor,
    stage: state.stage,
    wave: state.wave,
    hp: state.hp,
    equipped: state.equipped,
    bag: state.bag,
    status: persistStatus(state),
    startedAt: state.startedAt,
    finishedAt: state.finishedAt ?? null,
    stats: state.stats,
    restHealed: state.restHealed,
    restAppliedHp: state.restAppliedHp,
    pendingLoot: state.pendingLoot,
    dropPlan: state.dropPlan,
    encounter: state.encounter,
    waveStartHp: state.waveStartHp,
    retryCount: state.retryCount,
    itemSeq: state.itemSeq,
    defeatReason: state.status === 'defeat' ? state.defeatReason ?? state.battle?.reason ?? null : null,
  };
}

function persistStatus(state: RunState): RunStatus {
  if (state.status === 'battle') return 'map';
  return state.status;
}

export function hydrateState(data: SavedRun): RunState | null {
  if (!data || data.version !== 1 || !data.seed || !data.classId) return null;
  const base: RunState = {
    ...data,
    finishedAt: data.finishedAt ?? undefined,
    battle: null,
    error: null,
    bag: sortBag(data.bag || []),
    defeatReason: data.defeatReason ?? null,
  };
  if (base.status === 'map' || !base.encounter) return prepareWave(base);
  return base;
}

function browserStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function saveRun(state: RunState, storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false;
  const payload = JSON.stringify(serializableState(state));
  storage.setItem(SAVE_KEY, payload);
  return true;
}

export function loadRun(storage: StorageLike | null = browserStorage()): RunState | null {
  if (!storage) return null;
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    return hydrateState(JSON.parse(raw) as SavedRun);
  } catch {
    return null;
  }
}

export function hasSave(storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false;
  return Boolean(storage.getItem(SAVE_KEY));
}

export function clearSave(storage: StorageLike | null = browserStorage()): void {
  if (!storage) return;
  storage.removeItem(SAVE_KEY);
}

export function maybeSave(state: RunState, storage: StorageLike | null = browserStorage()): RunState {
  if (!storage) return state;
  if (['map', 'loot', 'rest', 'defeat', 'victory'].includes(state.status)) {
    saveRun(state, storage);
  }
  return state;
}

export function runDurationMs(state: RunState, now = Date.now()): number {
  const end = state.finishedAt ?? now;
  return Math.max(0, end - (state.startedAt ?? end));
}

export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export { makeItem };
