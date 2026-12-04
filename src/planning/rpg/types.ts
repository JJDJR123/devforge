/** 回合制小游戏 · 类型与常量。数值以锁定 v2 为准，不额外改规划书 13.2。 */

export const SAVE_KEY = 'planning.rpgGame.v1';
export const BAG_CAPACITY = 10;
export const DROP_CHANCE_EARLY = 0.6;
export const DROP_CHANCE_BOSS_WAVE = 1;

export type ClassId = 'warrior' | 'mage' | 'tank';
export type ColorId = 'red' | 'blue' | 'green';
export type SlotId = 'helmet' | 'armor' | 'boots';
export type ArchetypeId = 'assassin' | 'goblin-mage' | 'troll';
export type RunStatus = 'map' | 'brief' | 'battle' | 'loot' | 'between' | 'rest' | 'defeat' | 'victory';

export const CLASS_CODES: Record<ClassId, string> = { warrior: '01', mage: '02', tank: '03' };
export const COLOR_CODES: Record<ColorId, string> = { red: '01', blue: '02', green: '03' };
export const SLOT_CODES: Record<SlotId, string> = { helmet: '01', armor: '02', boots: '03' };

export const COLOR_NAMES: Record<ColorId, string> = { red: '赤红', blue: '湛蓝', green: '苍绿' };
export const CLASS_NAMES: Record<ClassId, string> = { warrior: '战士', mage: '法师', tank: '坦克' };
export const SLOT_NAMES: Record<SlotId, string> = { helmet: '头盔', armor: '护甲', boots: '鞋子' };

export const SLOTS: SlotId[] = ['helmet', 'armor', 'boots'];
export const COLORS: ColorId[] = ['red', 'blue', 'green'];
export const CLASS_IDS: ClassId[] = ['warrior', 'mage', 'tank'];

export type StatWeights = { hp: number; def: number; atk: number };

export const COLOR_WEIGHTS: Record<ColorId, StatWeights> = {
  red: { hp: 6, def: 2, atk: 2 },
  green: { hp: 2, def: 6, atk: 2 },
  blue: { hp: 2, def: 2, atk: 6 },
};

export type ClassDef = {
  id: ClassId;
  name: string;
  weights: StatWeights;
  baseBudget: number;
  corrections: { hp: number; def: number; atk: number; damage: number };
  spd: number;
  blurb: string;
};

export const CLASSES: ClassDef[] = [
  {
    id: 'warrior',
    name: '战士',
    weights: { hp: 4, def: 3, atk: 3 },
    baseBudget: 100,
    corrections: { hp: 1, def: 1, atk: 1, damage: 1 },
    spd: 20,
    blurb: '生命、防御与攻击较为均衡，速度中等。',
  },
  {
    id: 'mage',
    name: '法师',
    weights: { hp: 3, def: 2, atk: 5 },
    baseBudget: 100,
    corrections: { hp: 0.95, def: 0.95, atk: 1.2, damage: 1 },
    spd: 24,
    blurb: '速度与攻击更高，生命和防御略低。',
  },
  {
    id: 'tank',
    name: '坦克',
    weights: { hp: 6, def: 3, atk: 1 },
    baseBudget: 100,
    corrections: { hp: 1.5, def: 1.1, atk: 1, damage: 1.1 },
    spd: 16,
    blurb: '生命与防御突出，出手较慢，伤害有少量加成。',
  },
];

export type Archetype = {
  id: ArchetypeId;
  name: string;
  short: string;
  hpCoeff: number;
  defCoeff: number;
  atkCoeff: number;
  spd: number;
  slots: number;
};

export const ARCHETYPES: Archetype[] = [
  { id: 'assassin', name: '哥布林刺客', short: '刺客', hpCoeff: 0.8, defCoeff: 0.7, atkCoeff: 1.3, spd: 26, slots: 1 },
  { id: 'goblin-mage', name: '哥布林法师', short: '法师怪', hpCoeff: 0.7, defCoeff: 0.6, atkCoeff: 1.5, spd: 22, slots: 1 },
  { id: 'troll', name: '巨魔', short: '巨魔', hpCoeff: 1.5, defCoeff: 1.2, atkCoeff: 0.9, spd: 14, slots: 2 },
];

export const SMALL_ARCHETYPE_IDS: ArchetypeId[] = ['assassin', 'goblin-mage'];

export const EQUIPMENT = {
  baseSetBudget: 300,
  tierBudgetMultipliers: { 1: 1, 2: 1.5, 3: 2, 4: 2.5, 5: 3, 6: 3.5 } as Record<number, number>,
  classShare: 0.4,
  slotShare: 0.36,
  colorShare: 0.24,
  critBudgetRatio: 0.1,
  slotCritShare: { helmet: 0.4, armor: 0.2, boots: 0.4 } as Record<SlotId, number>,
  colorCritFactor: { red: 0.9, green: 1.0, blue: 1.1 } as Record<ColorId, number>,
};

export const RULES = {
  defenseK: 1,
  minDamage: 1,
  critConstant: 100,
  critRateCap: 0.75,
  critDamage: 1.5,
  actionValueScale: 10000,
  eliteStatMult: 1.2,
  finalBossStatMult: 1.1,
  restRatio: 0.3,
  actionLimit: 200,
  monsterHpBase: 120,
  monsterDefBase: 20,
  monsterAtkBase: 24,
};

/** 关卡系数以锁定 v2 为准。第 7 关攻击是 0.85，不再沿用 v1 的 0.75。 */
export type StageDef = {
  stage: number;
  hpCoeff: number;
  atkCoeff: number;
  defCoeff: number;
  dropTier: number;
};

export const STAGES: StageDef[] = [
  { stage: 1, hpCoeff: 0.6, atkCoeff: 0.08, defCoeff: 1, dropTier: 1 },
  { stage: 2, hpCoeff: 3, atkCoeff: 0.2, defCoeff: 1.25, dropTier: 2 },
  { stage: 3, hpCoeff: 5.5, atkCoeff: 0.46, defCoeff: 1.5, dropTier: 3 },
  { stage: 4, hpCoeff: 7.5, atkCoeff: 0.62, defCoeff: 2, dropTier: 4 },
  { stage: 5, hpCoeff: 11, atkCoeff: 0.7, defCoeff: 2.5, dropTier: 5 },
  { stage: 6, hpCoeff: 13, atkCoeff: 0.85, defCoeff: 3, dropTier: 6 },
  { stage: 7, hpCoeff: 16, atkCoeff: 0.85, defCoeff: 3, dropTier: 6 },
];

export type Item = {
  id: string;
  name: string;
  hp: number;
  def: number;
  atk: number;
  crit: number;
  slot: SlotId;
  color: ColorId;
  tier: number;
  classId: ClassId;
  uid?: string;
};

export type Equipped = Record<SlotId, Item | null>;

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function getClass(id: ClassId): ClassDef {
  const found = CLASSES.find((item) => item.id === id);
  if (!found) throw new Error(`未知职业：${id}`);
  return found;
}

export function getArchetype(id: string): Archetype {
  const found = ARCHETYPES.find((item) => item.id === id);
  if (!found) throw new Error(`未知怪物原型：${id}`);
  return found;
}

export function getStage(stage: number): StageDef {
  const found = STAGES.find((item) => item.stage === stage);
  if (!found) throw new Error(`未知关卡：${stage}`);
  return found;
}

export function monsterSlotCost(id: string): number {
  return getArchetype(id).slots;
}

export function encounterSlotCount(monsters: Array<string | { id: string }>): number {
  return monsters.reduce((sum, mon) => sum + monsterSlotCost(typeof mon === 'string' ? mon : mon.id), 0);
}
