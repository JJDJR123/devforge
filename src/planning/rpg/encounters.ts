/** 关卡编制与掉落预掷。编制以锁定表为准：巨魔占 2 个怪物位。 */

import {
  COLORS,
  DROP_CHANCE_BOSS_WAVE,
  DROP_CHANCE_EARLY,
  RULES,
  SLOTS,
  SMALL_ARCHETYPE_IDS,
  encounterSlotCount,
  getArchetype,
  getClass,
  getStage,
  type Archetype,
  type ArchetypeId,
  type ClassId,
  type Item,
  type StageDef,
} from './types.ts';
import { createRng, pick } from './rng.ts';
import {
  applyItemAffix,
  calculateItemStats,
  createItemInstance,
  referencePanelFor,
  type PlayerPanel,
} from './equipment.ts';
import { baseDamage } from './rules.ts';

/** 第 2 小结合法编制：2 位小怪（可重复）、一只巨魔、或巨魔+一只小怪。不要两只巨魔。 */
export const WAVE2_TEMPLATES: ArchetypeId[][] = [
  ['assassin', 'assassin'],
  ['assassin', 'goblin-mage'],
  ['goblin-mage', 'assassin'],
  ['goblin-mage', 'goblin-mage'],
  ['troll'],
  ['troll', 'assassin'],
  ['assassin', 'troll'],
  ['troll', 'goblin-mage'],
  ['goblin-mage', 'troll'],
];

export type MonsterStat = {
  id: ArchetypeId;
  name: string;
  displayName: string;
  short: string;
  hp: number;
  def: number;
  atk: number;
  spd: number;
  elite: boolean;
  finalBoss: boolean;
  slots: number;
  archetype: Archetype;
};

export type EncounterMonster = MonsterStat & { index: number };

export type Encounter = {
  stage: number;
  wave: number;
  dropTier: number;
  hpCoeff: number;
  atkCoeff: number;
  defCoeff: number;
  elite: boolean;
  finalBattle: boolean;
  slotCount: number;
  monsters: EncounterMonster[];
};

export type DropPlan = {
  willDrop: boolean;
  item: Item | null;
  tier: number;
  chance: number;
};

const V3_TARGET_HITS = 11;
const V3_THREAT: Record<ArchetypeId, number> = {
  assassin: 1.15,
  'goblin-mage': 1,
  troll: 0.8,
};
const V3_HP_FACTOR: Record<ArchetypeId, number> = {
  assassin: 1,
  'goblin-mage': 0.9,
  troll: 1.5,
};

export function monsterStats(
  archetype: Archetype,
  coeffs: StageDef,
  elite = false,
  finalBoss = false,
  reference?: PlayerPanel,
  classId?: ClassId,
): MonsterStat {
  let hpF = coeffs.hpCoeff;
  let defF = coeffs.defCoeff;
  let atkF = coeffs.atkCoeff;
  if (elite) {
    hpF *= RULES.eliteStatMult;
    defF *= RULES.eliteStatMult;
    atkF *= RULES.eliteStatMult;
  }
  if (finalBoss) {
    hpF *= RULES.finalBossStatMult;
    defF *= RULES.finalBossStatMult;
    atkF *= RULES.finalBossStatMult;
  }
  const displayName = monsterDisplayName(archetype, elite, finalBoss);

  // A 方案：怪物强度从当前职业的关卡参考面板反推，保证各职业的挨打次数接近。
  if (reference) {
    const eliteMult = (elite ? RULES.eliteStatMult : 1) * (finalBoss ? RULES.finalBossStatMult : 1);
    const def = Math.round(RULES.monsterDefBase * archetype.defCoeff * coeffs.defCoeff * eliteMult);
    const playerDamage = baseDamage(reference.atk, def, reference.damageMult);
    const killHits = classId === 'tank' ? 1 : 1.5;
    const hp = Math.round(playerDamage * killHits * V3_HP_FACTOR[archetype.id] * eliteMult);
    const hit = (reference.hp / V3_TARGET_HITS) * V3_THREAT[archetype.id] * ((100 + reference.def) / 100);
    const atk = Math.round(hit * eliteMult);
    return {
      id: archetype.id,
      name: archetype.name,
      displayName,
      short: archetype.short,
      hp,
      def,
      atk,
      spd: archetype.spd,
      elite: Boolean(elite),
      finalBoss: Boolean(finalBoss),
      slots: archetype.slots,
      archetype,
    };
  }

  return {
    id: archetype.id,
    name: archetype.name,
    displayName,
    short: archetype.short,
    hp: Math.round(RULES.monsterHpBase * archetype.hpCoeff * hpF),
    def: Math.round(RULES.monsterDefBase * archetype.defCoeff * defF),
    atk: Math.round(RULES.monsterAtkBase * archetype.atkCoeff * atkF),
    spd: archetype.spd,
    elite: Boolean(elite),
    finalBoss: Boolean(finalBoss),
    slots: archetype.slots,
    archetype,
  };
}

export function monsterDisplayName(archetype: Archetype, elite: boolean, finalBoss: boolean): string {
  if (finalBoss) return `最终·${archetype.name}`;
  if (elite) return `精英·${archetype.name}`;
  return archetype.name;
}

export function pickWaveMonsterIds(rng: () => number, wave: number): ArchetypeId[] {
  if (wave === 1) {
    return [pick(rng, SMALL_ARCHETYPE_IDS), pick(rng, SMALL_ARCHETYPE_IDS)];
  }
  if (wave === 3) {
    return ['troll', pick(rng, SMALL_ARCHETYPE_IDS)];
  }
  return pick(rng, WAVE2_TEMPLATES).slice();
}

export function generateEncounter(runSeed: string, stage: number, wave: number, classId?: ClassId): Encounter {
  if (wave < 1 || wave > 3) throw new Error(`无效小结：${wave}`);
  const coeffs = getStage(stage);
  const elite = wave === 3;
  const finalBoss = stage === 7 && wave === 3;
  const reference = classId ? referencePanelFor(classId, stage) : undefined;
  const rng = createRng(runSeed, 'encounter', stage, wave);
  const ids = pickWaveMonsterIds(rng, wave);
  const monsters = ids.map((id, index) => {
    const stats = monsterStats(getArchetype(id), coeffs, elite, finalBoss, reference, classId);
    return { ...stats, index };
  });
  return {
    stage,
    wave,
    dropTier: coeffs.dropTier,
    hpCoeff: coeffs.hpCoeff,
    atkCoeff: coeffs.atkCoeff,
    defCoeff: coeffs.defCoeff,
    elite,
    finalBattle: finalBoss,
    slotCount: encounterSlotCount(monsters),
    monsters,
  };
}

export function rollDropPlan(runSeed: string, stage: number, wave: number, classId: ClassId, entry = 0): DropPlan {
  const coeffs = getStage(stage);
  const chance = wave === 3 ? DROP_CHANCE_BOSS_WAVE : DROP_CHANCE_EARLY;
  const chanceRng = createRng(runSeed, 'drop-chance', stage, wave, entry);
  const willDrop = chanceRng() < chance;
  if (!willDrop) {
    return { willDrop: false, item: null, tier: coeffs.dropTier, chance };
  }
  const itemRng = createRng(runSeed, 'drop-item', stage, wave, entry);
  const color = pick(itemRng, COLORS);
  const slot = pick(itemRng, SLOTS);
  const template = calculateItemStats(getClass(classId), color, slot, coeffs.dropTier);
  const affixRng = createRng(runSeed, 'drop-affix', stage, wave, entry);
  const rolled = applyItemAffix(template, affixRng);
  const item = createItemInstance(rolled, `drop-${stage}-${wave}-e${entry}-${template.id}`);
  return { willDrop: true, item, tier: coeffs.dropTier, chance };
}

export function isLegalWave2(monsters: Array<string | { id: string }>): boolean {
  const ids = monsters.map((mon) => (typeof mon === 'string' ? mon : mon.id));
  const trolls = ids.filter((id) => id === 'troll').length;
  const smalls = ids.filter((id) => (SMALL_ARCHETYPE_IDS as string[]).includes(id)).length;
  if (ids.length !== trolls + smalls) return false;
  if (trolls >= 2) return false;
  const slots = encounterSlotCount(ids);
  if (trolls === 0) return slots === 2 && smalls === 2;
  if (trolls === 1 && smalls === 0) return slots === 2;
  if (trolls === 1 && smalls === 1) return slots === 3;
  return false;
}

export function describeEncounter(encounter: Encounter): { title: string; names: string } {
  const names = encounter.monsters.map((mon) => mon.displayName).join('、');
  const title = encounter.finalBattle
    ? `第 ${encounter.stage} 关 · 最终战`
    : `第 ${encounter.stage} 关 · 第 ${encounter.wave} 小结`;
  return { title, names };
}
