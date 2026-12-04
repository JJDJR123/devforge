/** 装备生成与玩家面板。算法与锁定表对齐：先 allocateInteger，再分别取整修正。 */

import {
  CLASS_CODES,
  CLASSES,
  COLOR_CODES,
  COLOR_NAMES,
  COLOR_WEIGHTS,
  COLORS,
  EQUIPMENT,
  SLOT_CODES,
  SLOT_NAMES,
  SLOTS,
  getClass,
  type ClassDef,
  type ClassId,
  type ColorId,
  type Equipped,
  type Item,
  type SlotId,
} from './types.ts';
import { allocateInteger, splitSetBudget } from './rules.ts';

export type RawStats = { hp: number; def: number; atk: number };

export type PlayerPanel = {
  hp: number;
  def: number;
  atk: number;
  crit: number;
  spd: number;
  damageMult: number;
  base: RawStats;
  gear: RawStats;
  gearRaw: RawStats & { crit: number };
  baseRaw: RawStats;
  classId: ClassId;
  className: string;
};

export function classBaseStats(character: ClassDef): RawStats {
  const [hp, def, atk] = allocateInteger(
    [character.weights.hp, character.weights.def, character.weights.atk],
    character.baseBudget,
  );
  return { hp, def, atk };
}

export function budgetForTier(tier: number): number {
  return Math.round(EQUIPMENT.baseSetBudget * EQUIPMENT.tierBudgetMultipliers[tier]);
}

export function itemName(tier: number, color: ColorId, slot: SlotId): string {
  return `v${tier} ${COLOR_NAMES[color]}${SLOT_NAMES[slot]}`;
}

export function calculateItemStats(character: ClassDef, color: ColorId, slot: SlotId, tier: number): Item {
  const setBudget = budgetForTier(tier);
  const total = splitSetBudget(setBudget)[slot];
  const classPart = total * EQUIPMENT.classShare;
  const slotPart = total * EQUIPMENT.slotShare;
  const colorPart = total * EQUIPMENT.colorShare;
  const classWeightSum = character.weights.hp + character.weights.def + character.weights.atk;
  const colorWeight = COLOR_WEIGHTS[color];
  const colorSum = colorWeight.hp + colorWeight.def + colorWeight.atk;
  const slotIndex = slot === 'helmet' ? 0 : slot === 'armor' ? 1 : 2;
  const raw = [0, 0, 0];
  raw[0] += (classPart * character.weights.hp) / classWeightSum + (colorPart * colorWeight.hp) / colorSum;
  raw[1] += (classPart * character.weights.def) / classWeightSum + (colorPart * colorWeight.def) / colorSum;
  raw[2] += (classPart * character.weights.atk) / classWeightSum + (colorPart * colorWeight.atk) / colorSum;
  raw[slotIndex] += slotPart;
  const [hp, def, atk] = allocateInteger(raw, Math.max(0, Math.floor(total)));
  const setCritBudget = Math.round(setBudget * EQUIPMENT.critBudgetRatio);
  const crit = Math.round(setCritBudget * EQUIPMENT.slotCritShare[slot] * EQUIPMENT.colorCritFactor[color]);
  const id = `10-${String(tier).padStart(2, '0')}-${COLOR_CODES[color]}-${SLOT_CODES[slot]}-${CLASS_CODES[character.id]}`;
  return {
    id,
    name: itemName(tier, color, slot),
    hp,
    def,
    atk,
    crit,
    slot,
    color,
    tier,
    classId: character.id,
  };
}

export function createItemInstance(item: Item, uid: string): Item {
  return { ...item, uid };
}

/** 掉落实例四维浮动。消耗顺序：生命 → 防御 → 攻击 → 暴击。 */
export function applyItemAffix(item: Item, rng: () => number): Item {
  const factorHp = 0.95 + rng() * 0.10;
  const factorDef = 0.95 + rng() * 0.10;
  const factorAtk = 0.95 + rng() * 0.10;
  const factorCrit = 0.95 + rng() * 0.10;
  return {
    ...item,
    hp: Math.max(1, Math.round(item.hp * factorHp)),
    def: Math.max(1, Math.round(item.def * factorDef)),
    atk: Math.max(1, Math.round(item.atk * factorAtk)),
    crit: item.crit > 0 ? Math.max(1, Math.round(item.crit * factorCrit)) : 0,
  };
}

export function makeItem(classId: ClassId, color: ColorId, slot: SlotId, tier: number, uid?: string): Item {
  const item = calculateItemStats(getClass(classId), color, slot, tier);
  return uid == null ? item : createItemInstance(item, uid);
}

export function emptyEquipped(): Equipped {
  return { helmet: null, armor: null, boots: null };
}

export function wornItems(equipped: Equipped): Item[] {
  return SLOTS.map((slot) => equipped[slot]).filter((item): item is Item => item != null);
}

export function buildPlayerStats(character: ClassDef, items: Array<Item | null | undefined>): PlayerPanel {
  const baseRaw = classBaseStats(character);
  const worn = items.filter((item): item is Item => item != null);
  const gearRaw = worn.reduce(
    (stats, item) => ({
      hp: stats.hp + item.hp,
      def: stats.def + item.def,
      atk: stats.atk + item.atk,
      crit: stats.crit + item.crit,
    }),
    { hp: 0, def: 0, atk: 0, crit: 0 },
  );
  const c = character.corrections;
  const correct = (value: number, multiplier: number) => Math.max(1, Math.round(value * multiplier));
  const base = { hp: correct(baseRaw.hp, c.hp), def: correct(baseRaw.def, c.def), atk: correct(baseRaw.atk, c.atk) };
  const gear = worn.length === 0
    ? { hp: 0, def: 0, atk: 0 }
    : { hp: correct(gearRaw.hp, c.hp), def: correct(gearRaw.def, c.def), atk: correct(gearRaw.atk, c.atk) };
  return {
    hp: base.hp + gear.hp,
    def: base.def + gear.def,
    atk: base.atk + gear.atk,
    crit: gearRaw.crit,
    spd: character.spd,
    damageMult: c.damage,
    base,
    gear,
    gearRaw,
    baseRaw,
    classId: character.id,
    className: character.name,
  };
}

export function panelFromLoadout(classId: ClassId, equipped: Equipped): PlayerPanel {
  return buildPlayerStats(getClass(classId), wornItems(equipped));
}

export function startingSet(classId: ClassId, color: ColorId, uidPrefix = 'start'): Equipped {
  const character = getClass(classId);
  const equipped = {} as Equipped;
  for (const slot of SLOTS) {
    equipped[slot] = createItemInstance(
      calculateItemStats(character, color, slot, 1),
      `${uidPrefix}-${slot}`,
    );
  }
  return equipped;
}

/** A 方案：按职业和关卡生成参考面板，怪物数值从这里反推。 */
export function referencePanelFor(classId: ClassId, stage: number): PlayerPanel {
  const character = getClass(classId);
  const tier = stage <= 2 ? 1 : stage - 1;
  const slots: SlotId[] = stage === 1 ? [] : stage === 2 ? ['helmet', 'boots'] : [...SLOTS];
  const items = slots.map((slot) => calculateItemStats(character, 'red', slot, tier));
  return buildPlayerStats(character, items);
}

export function allCatalogItems(): Item[] {
  const items: Item[] = [];
  for (const character of CLASSES) {
    for (let tier = 1; tier <= 6; tier += 1) {
      for (const color of COLORS) {
        for (const slot of SLOTS) {
          items.push(calculateItemStats(character, color, slot, tier));
        }
      }
    }
  }
  return items;
}

export function sortBag(items: Item[]): Item[] {
  const slotRank = Object.fromEntries(SLOTS.map((slot, index) => [slot, index])) as Record<SlotId, number>;
  const colorRank = Object.fromEntries(COLORS.map((color, index) => [color, index])) as Record<ColorId, number>;
  return [...items].sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (slotRank[a.slot] !== slotRank[b.slot]) return slotRank[a.slot] - slotRank[b.slot];
    if (colorRank[a.color] !== colorRank[b.color]) return colorRank[a.color] - colorRank[b.color];
    return a.id.localeCompare(b.id) || String(a.uid || '').localeCompare(String(b.uid || ''));
  });
}

export function sameColorSet(character: ClassDef, color: ColorId, tier: number) {
  const items = SLOTS.map((slot) => calculateItemStats(character, color, slot, tier));
  const player = buildPlayerStats(character, items);
  return { character, color, colorName: COLOR_NAMES[color], tier, items, player };
}
