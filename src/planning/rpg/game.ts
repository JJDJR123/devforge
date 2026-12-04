/** 关卡流程、掉落、背包、层末换装与存档。规则以锁定 v2 为准。 */

import {
  BAG_CAPACITY,
  SAVE_KEY,
  getClass,
  type ClassId,
  type ColorId,
  type Equipped,
  type Item,
  type RunStatus,
  type StorageLike,
} from './types.ts';
import { createRunSeed } from './rng.ts';
import { emptyEquipped, makeItem, panelFromLoadout, sortBag, type PlayerPanel } from './equipment.ts';
import { generateEncounter, rollDropPlan, type DropPlan, type Encounter } from './encounters.ts';
import { performPlayerAttack, selectTarget, startBattle, type BattleReason, type BattleState } from './battle.ts';

export { SAVE_KEY, BAG_CAPACITY };

export const SAVE_VERSION = 3;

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
  startColor: ColorId | null;
  stage: number;
  wave: number;
  hp: number;
  equipped: Equipped;
  bag: Item[];
  status: RunStatus;
  startedAt: number;
  finishedAt?: number;
  stats: RunStats;
  pendingLoot: Item | null;
  dropPlan: DropPlan | null;
  encounter: Encounter | null;
  battle: BattleState | null;
  waveStartHp: number;
  retryCount: number;
  itemSeq: number;
  error: string | null;
  defeatReason: BattleReason | null;
  clearedStage: number;
  clearedWave: number;
  replaying: boolean;
  chain: boolean;
  entry: number;
  visits: Record<string, number>;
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
  if (!state.pendingLoot) return false;
  const old = state.equipped[state.pendingLoot.slot];
  return !old || !isBagFull(state);
}

export function canStoreLoot(state: RunState): boolean {
  return Boolean(state.pendingLoot) && !isBagFull(state);
}

export function isCleared(state: RunState, stage: number, wave: number): boolean {
  if (stage < state.clearedStage) return true;
  return stage === state.clearedStage && wave <= state.clearedWave;
}

export function frontier(state: RunState): { stage: number; wave: number } | null {
  if (state.clearedStage >= 7 && state.clearedWave >= 3) return null;
  if (state.clearedStage <= 0) return { stage: 1, wave: 1 };
  if (state.clearedWave < 3) return { stage: state.clearedStage, wave: state.clearedWave + 1 };
  if (state.clearedStage >= 7) return null;
  return { stage: state.clearedStage + 1, wave: 1 };
}

export function canEnterStage(state: RunState, stage: number): boolean {
  if (stage < 1 || stage > 7) return false;
  if (stage === 1) return true;
  return isCleared(state, stage - 1, 3);
}

/** 地图只选关。不能直接进入第 2、第 3 小结。 */
export function canEnter(state: RunState, stage: number, wave: number): boolean {
  return wave === 1 && canEnterStage(state, stage);
}

function nodeKey(stage: number, wave: number): string {
  return `${stage}-${wave}`;
}

export function createRun({
  classId,
  seed,
  startedAt,
}: {
  classId: ClassId;
  color?: ColorId;
  seed?: string;
  startedAt?: number;
}): RunState {
  const character = getClass(classId);
  const runSeed = seed || createRunSeed();
  const equipped = emptyEquipped();
  const panel = panelFromLoadout(classId, equipped);
  return {
    seed: runSeed,
    classId,
    className: character.name,
    startColor: null,
    stage: 1,
    wave: 1,
    hp: panel.hp,
    equipped,
    bag: [],
    status: 'map',
    startedAt: startedAt ?? Date.now(),
    stats: emptyStats(),
    pendingLoot: null,
    dropPlan: null,
    encounter: null,
    battle: null,
    waveStartHp: panel.hp,
    retryCount: 0,
    itemSeq: 1,
    error: null,
    defeatReason: null,
    clearedStage: 0,
    clearedWave: 0,
    replaying: false,
    chain: false,
    entry: 0,
    visits: {},
  };
}

export function prepareWave(state: RunState): RunState {
  const encounter = generateEncounter(state.seed, state.stage, state.wave, state.classId);
  const dropPlan = rollDropPlan(state.seed, state.stage, state.wave, state.classId, state.entry);
  return {
    ...state,
    status: 'brief',
    encounter,
    dropPlan,
    pendingLoot: null,
    battle: null,
    waveStartHp: state.hp,
    defeatReason: null,
    error: null,
  };
}

export function enterStage(state: RunState, stage: number): RunState {
  if (state.status !== 'map' && state.status !== 'rest') return state;
  if (!canEnterStage(state, stage)) return { ...state, error: '还不能进入这一关。' };
  const wave = 1;
  const key = nodeKey(stage, wave);
  const entry = (state.visits[key] ?? 0) + 1;
  const panel = playerPanel(state);
  return prepareWave({
    ...state,
    stage,
    wave,
    hp: panel.hp,
    replaying: isCleared(state, stage, wave),
    chain: false,
    entry,
    visits: { ...state.visits, [key]: entry },
    retryCount: 0,
  });
}

export function enterNode(state: RunState, stage: number, wave: number): RunState {
  if (wave !== 1) return { ...state, error: '从地图进入必须从第 1 小结开始。' };
  return enterStage(state, stage);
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
  const already = isCleared(state, state.stage, state.wave);
  const progressed: RunState = {
    ...state,
    replaying: already,
    clearedStage: already ? state.clearedStage : state.stage,
    clearedWave: already ? state.clearedWave : state.wave,
  };
  const plan = progressed.dropPlan;
  if (plan?.willDrop && plan.item) {
    return { ...progressed, status: 'loot', pendingLoot: plan.item, error: null };
  }
  return finishClear(progressed);
}

export function discardPendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return state;
  return finishClear({ ...state, pendingLoot: null });
}

export function storePendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return { ...state, error: '没有可存入的掉落。' };
  if (isBagFull(state)) return { ...state, error: '背包已满，必须先丢弃一件背包物品。' };
  const bag = sortBag([...state.bag, state.pendingLoot]);
  return finishClear({
    ...state,
    bag,
    pendingLoot: null,
    stats: { ...state.stats, drops: state.stats.drops + 1 },
    error: null,
  });
}

export function equipPendingLoot(state: RunState): RunState {
  if (state.status !== 'loot' || !state.pendingLoot) return { ...state, error: '没有可装备的掉落。' };
  const loot = state.pendingLoot;
  const old = state.equipped[loot.slot];
  if (old && isBagFull(state)) {
    return { ...state, error: '背包已满，必须先丢弃一件背包物品。不能静默销毁旧装备。' };
  }
  const equipped: Equipped = { ...state.equipped, [loot.slot]: loot };
  const bag = old ? sortBag([...state.bag, old]) : state.bag;
  const panel = panelFromLoadout(state.classId, equipped);
  const hp = Math.min(state.hp, panel.hp);
  return finishClear({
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
  if (state.status !== 'rest') return { ...state, error: '现在不能换装。换装在每关第 3 小结结束后。' };
  const item = state.bag.find((bagItem) => bagItem.uid === uid);
  if (!item) return { ...state, error: '找不到要装备的物品。' };
  const old = state.equipped[item.slot];
  const bag = sortBag(old
    ? [...state.bag.filter((bagItem) => bagItem.uid !== uid), old]
    : state.bag.filter((bagItem) => bagItem.uid !== uid));
  const equipped: Equipped = { ...state.equipped, [item.slot]: item };
  const panel = panelFromLoadout(state.classId, equipped);
  return { ...state, equipped, bag, hp: panel.hp, error: null };
}

function finishClear(state: RunState): RunState {
  const panel = playerPanel(state);
  if (!state.replaying && state.stage === 7 && state.wave === 3) {
    return {
      ...state,
      status: 'victory',
      hp: panel.hp,
      pendingLoot: null,
      finishedAt: Date.now(),
      error: null,
    };
  }
  if (state.wave === 3) {
    return {
      ...state,
      status: 'rest',
      hp: panel.hp,
      pendingLoot: null,
      chain: false,
      error: null,
    };
  }
  return {
    ...state,
    status: 'between',
    pendingLoot: null,
    chain: true,
    error: null,
  };
}

export function continueChain(state: RunState): RunState {
  if (state.status !== 'between' || state.wave >= 3) return state;
  const wave = state.wave + 1;
  const key = nodeKey(state.stage, wave);
  const entry = (state.visits[key] ?? 0) + 1;
  return prepareWave({
    ...state,
    wave,
    replaying: isCleared(state, state.stage, wave),
    chain: true,
    entry,
    visits: { ...state.visits, [key]: entry },
    retryCount: 0,
    error: null,
  });
}

export function returnToMap(state: RunState): RunState {
  if (state.status === 'map') return state;
  if (state.status === 'defeat' && !state.replaying) {
    return { ...state, error: '当前小结还没通过，不能回到地图。' };
  }
  if (!['brief', 'between', 'rest', 'defeat'].includes(state.status)) return state;
  const panel = playerPanel(state);
  return {
    ...state,
    status: 'map',
    hp: panel.hp,
    chain: false,
    battle: null,
    pendingLoot: null,
    encounter: null,
    dropPlan: null,
    error: null,
    defeatReason: null,
  };
}

export function continueFromRest(state: RunState): RunState {
  if (state.status !== 'rest') return state;
  return returnToMap(state);
}

export function retryDefeat(state: RunState): RunState {
  if (state.status !== 'defeat') return state;
  const panel = playerPanel(state);
  return {
    ...state,
    status: 'brief',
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
  version: 3;
  seed: string;
  classId: ClassId;
  className: string;
  startColor: ColorId | null;
  stage: number;
  wave: number;
  hp: number;
  equipped: Equipped;
  bag: Item[];
  status: RunStatus;
  startedAt: number;
  finishedAt: number | null;
  stats: RunStats;
  pendingLoot: Item | null;
  dropPlan: DropPlan | null;
  encounter: Encounter | null;
  waveStartHp: number;
  retryCount: number;
  itemSeq: number;
  defeatReason: BattleReason | null;
  clearedStage: number;
  clearedWave: number;
  replaying: boolean;
  chain: boolean;
  entry: number;
  visits: Record<string, number>;
};

function normalizeEquipped(value: Partial<Equipped> | null | undefined): Equipped {
  return {
    helmet: value?.helmet ?? null,
    armor: value?.armor ?? null,
    boots: value?.boots ?? null,
  };
}

export function serializableState(state: RunState): SavedRun {
  return {
    version: SAVE_VERSION,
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
    pendingLoot: state.pendingLoot,
    dropPlan: state.dropPlan,
    encounter: state.encounter,
    waveStartHp: state.waveStartHp,
    retryCount: state.retryCount,
    itemSeq: state.itemSeq,
    defeatReason: state.status === 'defeat' ? state.defeatReason ?? state.battle?.reason ?? null : null,
    clearedStage: state.clearedStage,
    clearedWave: state.clearedWave,
    replaying: state.replaying,
    chain: state.chain,
    entry: state.entry,
    visits: state.visits,
  };
}

function persistStatus(state: RunState): RunStatus {
  if (state.status === 'battle') return 'brief';
  return state.status;
}

export function hydrateState(data: SavedRun): RunState | null {
  if (!data || data.version !== SAVE_VERSION || !data.seed || !data.classId) return null;
  const base: RunState = {
    ...data,
    finishedAt: data.finishedAt ?? undefined,
    battle: null,
    error: null,
    bag: sortBag(data.bag || []),
    equipped: normalizeEquipped(data.equipped),
    defeatReason: data.defeatReason ?? null,
    visits: data.visits || {},
    clearedStage: data.clearedStage || 0,
    clearedWave: data.clearedWave || 0,
    replaying: Boolean(data.replaying),
    chain: Boolean(data.chain),
    entry: data.entry || 0,
    startColor: data.startColor ?? null,
  };
  if ((base.status === 'brief' || base.status === 'battle') && !base.encounter) {
    return { ...base, status: 'map', battle: null };
  }
  if (base.status === 'battle') return { ...base, status: 'brief', battle: null };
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
  storage.setItem(SAVE_KEY, JSON.stringify(serializableState(state)));
  return true;
}

export function loadRun(storage: StorageLike | null = browserStorage()): RunState | null {
  if (!storage) return null;
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const state = hydrateState(JSON.parse(raw) as SavedRun);
    if (!state) {
      storage.removeItem(SAVE_KEY);
      return null;
    }
    return state;
  } catch {
    storage.removeItem(SAVE_KEY);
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
  if (['map', 'brief', 'loot', 'between', 'rest', 'defeat', 'victory'].includes(state.status)) {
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
