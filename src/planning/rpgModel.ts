/* Text-only RPG model: data, equipment budget, battle simulation and balance test. */

export type RpgStat = { hp: number; def: number; atk: number };
export type RpgClassId = 'warrior' | 'mage' | 'tank';
export type RpgColor = 'red' | 'green' | 'blue';
export type RpgSlot = 'helmet' | 'armor' | 'boots';

export type ClassCorrection = {
  hp: number;
  def: number;
  atk: number;
  damage: number;
};

export type RpgClass = {
  id: RpgClassId;
  name: string;
  code: string;
  weights: RpgStat;
  baseBudget: number;
  corrections: ClassCorrection;
};

export type RpgArchetype = {
  id: string;
  name: string;
  hpFactor: number;
  defFactor: number;
  atkFactor: number;
};

export type RpgEquipment = {
  id: string;
  name: string;
  tier: number;
  color: RpgColor;
  slot: RpgSlot;
  classId: RpgClassId;
};

export type RpgModelConfig = {
  baseSetBudget: number;
  tierBudgetMultipliers: Record<number, number>;
  /** Derived from baseSetBudget × multipliers; kept for stored-model compatibility. */
  tierBudgets: Record<number, number>;
  monsterScales: Record<number, number>;
  /** Legacy single budget; migrated to tierBudgets on load. */
  fullSetBudget?: number;
  defenseCoefficient: number;
  jitter: number;
  maxRounds: number;
  autoDelay: number;
  maxTier: number;
};

export type RpgModel = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  config: RpgModelConfig;
  classes: RpgClass[];
  archetypes: RpgArchetype[];
  equipment: RpgEquipment[];
  notes: string;
};

export type ItemStats = RpgStat & {
  id: string;
  name: string;
  slot: RpgSlot;
  color: RpgColor;
  tier: number;
  classId: RpgClassId;
};

export type BattleSide = {
  name: string;
  hp: number;
  maxHp: number;
  def: number;
  atk: number;
  damageMultiplier?: number;
};

export type BattleEvent = {
  round: number;
  actor: 'player' | 'monster';
  text: string;
  damage: number;
  targetHp: number;
};

export type BattleState = {
  player: BattleSide;
  monster: BattleSide;
  round: number;
  log: BattleEvent[];
  winner: 'player' | 'monster' | 'timeout' | null;
};

export const CLASS_CODES: Record<RpgClassId, string> = {
  warrior: '01',
  mage: '02',
  tank: '03',
};

export const COLOR_CODES: Record<RpgColor, string> = {
  red: '01',
  blue: '02',
  green: '03',
};

export const SLOT_CODES: Record<RpgSlot, string> = {
  helmet: '01',
  armor: '02',
  boots: '03',
};

export const COLOR_NAMES: Record<RpgColor, string> = {
  red: '赤红',
  blue: '湛蓝',
  green: '苍绿',
};

export const SLOT_NAMES: Record<RpgSlot, string> = {
  helmet: '头盔',
  armor: '护甲',
  boots: '鞋子',
};

export const SLOT_WEIGHTS = [0.8, 1, 0.9] as const;
export const COLOR_WEIGHTS: Record<RpgColor, RpgStat> = {
  red: { hp: 6, def: 2, atk: 2 },
  green: { hp: 2, def: 6, atk: 2 },
  blue: { hp: 2, def: 2, atk: 6 },
};

const DEFAULT_CLASSES: RpgClass[] = [
  { id: 'warrior', name: '战士', code: '01', weights: { hp: 4, def: 3, atk: 3 }, baseBudget: 100, corrections: { hp: 1, def: 1, atk: 1, damage: 1 } },
  { id: 'mage', name: '法师', code: '02', weights: { hp: 3, def: 2, atk: 5 }, baseBudget: 100, corrections: { hp: 1, def: 0.95, atk: 1.2, damage: 1 } },
  { id: 'tank', name: '坦克', code: '03', weights: { hp: 6, def: 3, atk: 1 }, baseBudget: 100, corrections: { hp: 1.5, def: 1.1, atk: 1, damage: 1.1 } },
];

const DEFAULT_ARCHETYPES: RpgArchetype[] = [
  { id: 'assassin', name: '哥布林刺客', hpFactor: 0.8, defFactor: 0.7, atkFactor: 1.3 },
  { id: 'goblin-mage', name: '哥布林法师', hpFactor: 0.7, defFactor: 0.6, atkFactor: 1.5 },
  { id: 'troll', name: '巨魔', hpFactor: 1.5, defFactor: 1.2, atkFactor: 0.9 },
];

export const DEFAULT_CONFIG: RpgModelConfig = {
  baseSetBudget: 300,
  tierBudgetMultipliers: { 1: 1, 2: 1.5, 3: 2 },
  tierBudgets: { 1: 300, 2: 450, 3: 600 },
  monsterScales: { 1: 1, 2: 1.3, 3: 1.6 },
  defenseCoefficient: 1,
  jitter: 0.05,
  maxRounds: 200,
  autoDelay: 1500,
  maxTier: 3,
};

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function equipmentId(tier: number, color: RpgColor, slot: RpgSlot, classId: RpgClassId): string {
  return `10-${String(tier).padStart(2, '0')}-${COLOR_CODES[color]}-${SLOT_CODES[slot]}-${CLASS_CODES[classId]}`;
}

export function parseEquipmentId(id: string) {
  const match = /^10-?(\d{2})-?(\d{2})-?(\d{2})-?(\d{2})$/.exec(id.trim());
  if (!match) return null;
  const tier = Number(match[1]);
  const color = (Object.entries(COLOR_CODES).find(([, value]) => value === match[2])?.[0] || null) as RpgColor | null;
  const slot = (Object.entries(SLOT_CODES).find(([, value]) => value === match[3])?.[0] || null) as RpgSlot | null;
  const classId = (Object.entries(CLASS_CODES).find(([, value]) => value === match[4])?.[0] || null) as RpgClassId | null;
  if (!color || !slot || !classId || tier < 1) return null;
  return { tier, color, slot, classId };
}

function buildEquipment(classes: RpgClass[], maxTier: number): RpgEquipment[] {
  const items: RpgEquipment[] = [];
  for (const character of classes) {
    for (let tier = 1; tier <= maxTier; tier += 1) {
      for (const color of Object.keys(COLOR_CODES) as RpgColor[]) {
        for (const slot of Object.keys(SLOT_CODES) as RpgSlot[]) {
          items.push({
            id: equipmentId(tier, color, slot, character.id),
            name: `${character.name} · ${COLOR_NAMES[color]}${SLOT_NAMES[slot]} v${tier}`,
            tier,
            color,
            slot,
            classId: character.id,
          });
        }
      }
    }
  }
  return items;
}

export function createRpgModelId(): string {
  return uid('rpg');
}

export function createSeedModel(name = 'RPG 文本试炼', id = 'rpg-text'): RpgModel {
  const classes = DEFAULT_CLASSES.map((item) => ({ ...item, weights: { ...item.weights } }));
  const archetypes = DEFAULT_ARCHETYPES.map((item) => ({ ...item }));
  return {
    id,
    name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    config: { ...DEFAULT_CONFIG },
    classes,
    archetypes,
    equipment: buildEquipment(classes, DEFAULT_CONFIG.maxTier),
    notes: '用职业、装备和怪物数据跑一场纯文本战斗。先在左侧填入装备 ID，再点重置。',
  };
}

export function rebuildEquipment(model: RpgModel): RpgModel {
  return { ...model, equipment: buildEquipment(model.classes, model.config.maxTier) };
}

/** Largest remainder allocation, preserving the integer total. */
export function allocateInteger(values: number[], total: number): number[] {
  if (total <= 0) return values.map(() => 0);
  const sum = values.reduce((acc, value) => acc + Math.max(0, value), 0);
  if (!sum) {
    const base = new Array(values.length).fill(0);
    base[0] = total;
    return base;
  }
  const raw = values.map((value) => (Math.max(0, value) / sum) * total);
  const result = raw.map((value) => Math.floor(value));
  let remaining = total - result.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; index < order.length && remaining > 0; index += 1) {
    result[order[index].index] += 1;
    remaining -= 1;
  }
  return result;
}

export function splitSetBudget(total: number): { helmet: number; armor: number; boots: number } {
  const budget = Math.max(0, Math.floor(total));
  const base = Math.floor(budget / 3);
  const remainder = budget - base * 3;
  const result = { helmet: base, armor: base, boots: base };
  // Tie order: armor -> helmet -> boots.
  const priority: RpgSlot[] = ['armor', 'helmet', 'boots'];
  for (let index = 0; index < remainder; index += 1) result[priority[index % 3]] += 1;
  return result;
}

export function classBaseStats(character: RpgClass): RpgStat {
  const [hp, def, atk] = allocateInteger(
    [character.weights.hp, character.weights.def, character.weights.atk],
    character.baseBudget,
  );
  return { hp, def, atk };
}

export function budgetForTier(model: RpgModel, tier: number): number {
  const base = Math.max(0, Number(model.config.baseSetBudget ?? 300));
  const multiplier = Math.max(0, Number(model.config.tierBudgetMultipliers?.[tier] ?? 1));
  return Math.round(base * multiplier);
}

export function calculateItemStats(
  model: RpgModel,
  item: RpgEquipment,
  jitter: 'none' | 'random' | 'worst' = 'none',
): ItemStats {
  const character = model.classes.find((entry) => entry.id === item.classId);
  if (!character) throw new Error('职业不存在');
  const setBudget = budgetForTier(model, item.tier);
  const budgets = splitSetBudget(setBudget);
  const total = budgets[item.slot];
  const classPart = total * 0.4;
  const slotPart = total * 0.36;
  const colorPart = total * 0.24;
  const classWeightSum = character.weights.hp + character.weights.def + character.weights.atk;
  const colorWeight = COLOR_WEIGHTS[item.color];
  const colorSum = colorWeight.hp + colorWeight.def + colorWeight.atk;
  const slotIndex = item.slot === 'helmet' ? 0 : item.slot === 'armor' ? 1 : 2;
  const raw = [0, 0, 0];
  raw[0] += classPart * character.weights.hp / classWeightSum + colorPart * colorWeight.hp / colorSum;
  raw[1] += classPart * character.weights.def / classWeightSum + colorPart * colorWeight.def / colorSum;
  raw[2] += classPart * character.weights.atk / classWeightSum + colorPart * colorWeight.atk / colorSum;
  raw[slotIndex] += slotPart;
  const [baseHp, baseDef, baseAtk] = allocateInteger(raw, Math.max(0, Math.floor(total)));
  const factor = (value: number) => {
    if (!value) return 0;
    if (jitter === 'none') return value;
    if (jitter === 'worst') return Math.max(1, Math.round(value * (1 - model.config.jitter)));
    return Math.max(1, Math.round(value * (1 + (Math.random() * 2 - 1) * model.config.jitter)));
  };
  return {
    ...item,
    hp: factor(baseHp),
    def: factor(baseDef),
    atk: factor(baseAtk),
  };
}

export function generateMonster(archetype: RpgArchetype, level: number, scale = 1): BattleSide & { archetypeId: string; level: number } {
  const l = Math.max(1, Math.floor(level));
  const factor = Math.max(0.1, Number(scale) || 1);
  const hp = Math.round(120 * archetype.hpFactor * factor);
  const def = Math.round(20 * archetype.defFactor * factor);
  const atk = Math.round(24 * archetype.atkFactor * factor);
  return { name: `${archetype.name} v${l}`, hp, maxHp: hp, def, atk, archetypeId: archetype.id, level: l };
}

export function damage(attack: number, defense: number, coefficient: number): number {
  return Math.max(1, Math.round(attack * 100 / (100 + defense * coefficient)));
}

export function forecastBattle(player: RpgStat, monster: ReturnType<typeof generateMonster>, coefficient: number, damageMultiplier = 1) {
  const playerDps = damage(player.atk * damageMultiplier, monster.def, coefficient);
  const monsterDps = damage(monster.atk, player.def, coefficient);
  const playerTtk = Math.max(1, Math.ceil(monster.hp / playerDps));
  const monsterTtk = Math.max(1, Math.ceil(player.hp / monsterDps));
  return { playerDps, monsterDps, playerTtk, monsterTtk, winner: playerTtk <= monsterTtk ? 'player' as const : 'monster' as const };
}

export function createBattle(
  playerName: string,
  playerStats: RpgStat,
  monster: ReturnType<typeof generateMonster>,
  coefficient: number,
  maxRounds: number,
  damageMultiplier = 1,
): BattleState {
  return {
    player: { name: playerName, hp: playerStats.hp, maxHp: playerStats.hp, def: playerStats.def, atk: playerStats.atk, damageMultiplier },
    monster: { name: monster.name, hp: monster.hp, maxHp: monster.maxHp, def: monster.def, atk: monster.atk },
    round: 1,
    log: [],
    winner: null,
  };
}

export function advanceBattle(state: BattleState, coefficient: number, maxRounds: number): BattleState {
  if (state.winner || state.round > maxRounds) {
    return state.winner ? state : { ...state, winner: 'timeout' };
  }
  const playerDamage = damage(state.player.atk * (state.player.damageMultiplier ?? 1), state.monster.def, coefficient);
  const monsterAfter = Math.max(0, state.monster.hp - playerDamage);
  const log: BattleEvent[] = [{
    round: state.round,
    actor: 'player',
    damage: playerDamage,
    targetHp: monsterAfter,
    text: `${state.player.name} 攻击 ${state.monster.name}，造成 ${playerDamage} 伤害`,
  }];
  if (monsterAfter <= 0) {
    return { ...state, monster: { ...state.monster, hp: 0 }, log: [...state.log, ...log], winner: 'player' };
  }
  const monsterDamage = damage(state.monster.atk, state.player.def, coefficient);
  const playerAfter = Math.max(0, state.player.hp - monsterDamage);
  log.push({
    round: state.round,
    actor: 'monster',
    damage: monsterDamage,
    targetHp: playerAfter,
    text: `${state.monster.name} 反击，造成 ${monsterDamage} 伤害`,
  });
  const winner = playerAfter <= 0 ? 'monster' : state.round >= maxRounds ? 'timeout' : null;
  return {
    ...state,
    player: { ...state.player, hp: playerAfter },
    monster: { ...state.monster, hp: monsterAfter },
    log: [...state.log, ...log],
    round: state.round + 1,
    winner,
  };
}

export function runBattle(playerName: string, playerStats: RpgStat, monster: ReturnType<typeof generateMonster>, coefficient: number, maxRounds: number, damageMultiplier = 1): BattleState {
  let state = createBattle(playerName, playerStats, monster, coefficient, maxRounds, damageMultiplier);
  for (let index = 0; index < maxRounds + 2 && !state.winner; index += 1) {
    state = advanceBattle(state, coefficient, maxRounds);
  }
  return state;
}

export type GuaranteeFailure = {
  classId: RpgClassId;
  tier: number;
  colors: Record<RpgSlot, RpgColor>;
  monster: string;
  reason: string;
};

export function runGuaranteeTest(model: RpgModel): { total: number; wins: number; failures: GuaranteeFailure[] } {
  const failures: GuaranteeFailure[] = [];
  let total = 0;
  let wins = 0;
  const colors = Object.keys(COLOR_CODES) as RpgColor[];
  for (const character of model.classes) {
    const base = classBaseStats(character);
    for (let tier = 1; tier <= model.config.maxTier; tier += 1) {
      for (const helmetColor of colors) {
        for (const armorColor of colors) {
          for (const bootsColor of colors) {
            const picked = { helmet: helmetColor, armor: armorColor, boots: bootsColor };
            const items = (Object.keys(picked) as RpgSlot[]).map((slot) => {
              const item = model.equipment.find((entry) => entry.tier === tier && entry.color === picked[slot] && entry.slot === slot && entry.classId === character.id);
              return item ? calculateItemStats(model, item, 'worst') : null;
            });
            if (items.some((item) => !item)) continue;
            const gear = items.reduce((acc, item) => ({ hp: acc.hp + item!.hp, def: acc.def + item!.def, atk: acc.atk + item!.atk }), { hp: 0, def: 0, atk: 0 });
            const corrections = character.corrections || { hp: 1, def: 1, atk: 1, damage: 1 };
            const stats = { hp: Math.round((base.hp + gear.hp) * corrections.hp), def: Math.round((base.def + gear.def) * corrections.def), atk: Math.round((base.atk + gear.atk) * corrections.atk) };
            for (const archetype of model.archetypes) {
              total += 1;
              const battle = runBattle(character.name, stats, generateMonster(archetype, tier, model.config.monsterScales?.[tier] ?? 1), model.config.defenseCoefficient, model.config.maxRounds, corrections.damage);
              if (battle.winner === 'player') wins += 1;
              else failures.push({ classId: character.id, tier, colors: picked, monster: `${archetype.name} v${tier}`, reason: battle.winner === 'timeout' ? '超过回合上限' : '玩家死亡' });
            }
          }
        }
      }
    }
  }
  return { total, wins, failures };
}

export type GuaranteeCell = {
  classId: RpgClassId;
  className: string;
  colors: Record<RpgSlot, RpgColor>;
  margin: number;
  playerTtk: number;
  monsterTtk: number;
  worstTier: number;
  worstMonster: string;
  wins: number;
  total: number;
};

export type GuaranteeMatrix = {
  cells: GuaranteeCell[];
  total: number;
  passes: number;
  totalBattles: number;
  wonBattles: number;
  worst: GuaranteeCell | null;
  worstCells: GuaranteeCell[];
  allPass: boolean;
};

export type CoefficientComparisonRow = {
  classId: RpgClassId;
  className: string;
  fromMargin: number;
  toMargin: number;
  drop: number;
};

export type CoefficientComparison = {
  from: number;
  to: number;
  rows: CoefficientComparisonRow[];
  worstClass: CoefficientComparisonRow | null;
  fromWorst: GuaranteeCell | null;
  toWorst: GuaranteeCell | null;
};

/**
 * 81 格 = 3 职业 × 27 个颜色组合。
 * 每格对 3 个品级 × 3 种怪物做最坏抖动测试，取余量最小的一场作为该格结果。
 * 余量 = 怪物 TTK - 玩家 TTK；负数表示玩家在击杀前会先死。
 */
export function runGuaranteeMatrix(model: RpgModel): GuaranteeMatrix {
  const colors = Object.keys(COLOR_CODES) as RpgColor[];
  const cells: GuaranteeCell[] = [];
  let totalBattles = 0;
  let wonBattles = 0;

  for (const character of model.classes) {
    const base = classBaseStats(character);
    const corrections = character.corrections || { hp: 1, def: 1, atk: 1, damage: 1 };
    for (const helmetColor of colors) {
      for (const armorColor of colors) {
        for (const bootsColor of colors) {
          const picked = { helmet: helmetColor, armor: armorColor, boots: bootsColor };
          let cell: GuaranteeCell | null = null;
          for (let tier = 1; tier <= model.config.maxTier; tier += 1) {
            const items = (Object.keys(picked) as RpgSlot[]).map((slot) => {
              const item = model.equipment.find((entry) => entry.tier === tier && entry.color === picked[slot] && entry.slot === slot && entry.classId === character.id);
              return item ? calculateItemStats(model, item, 'worst') : null;
            });
            if (items.some((item) => !item)) continue;
            const gear = items.reduce((acc, item) => ({ hp: acc.hp + item!.hp, def: acc.def + item!.def, atk: acc.atk + item!.atk }), { hp: 0, def: 0, atk: 0 });
            const stats = {
              hp: Math.round((base.hp + gear.hp) * corrections.hp),
              def: Math.round((base.def + gear.def) * corrections.def),
              atk: Math.round((base.atk + gear.atk) * corrections.atk),
            };
            for (const archetype of model.archetypes) {
              totalBattles += 1;
              const monster = generateMonster(archetype, tier, model.config.monsterScales?.[tier] ?? 1);
              const forecast = forecastBattle(stats, monster, model.config.defenseCoefficient, corrections.damage);
              const margin = forecast.monsterTtk - forecast.playerTtk;
              const won = forecast.winner === 'player';
              if (won) wonBattles += 1;
              if (!cell) {
                cell = {
                  classId: character.id,
                  className: character.name,
                  colors: picked,
                  margin,
                  playerTtk: forecast.playerTtk,
                  monsterTtk: forecast.monsterTtk,
                  worstTier: tier,
                  worstMonster: monster.name,
                  wins: won ? 1 : 0,
                  total: 1,
                };
              } else {
                cell.total += 1;
                if (won) cell.wins += 1;
                if (margin < cell.margin || (margin === cell.margin && forecast.playerTtk > cell.playerTtk)) {
                  cell.margin = margin;
                  cell.playerTtk = forecast.playerTtk;
                  cell.monsterTtk = forecast.monsterTtk;
                  cell.worstTier = tier;
                  cell.worstMonster = monster.name;
                }
              }
            }
          }
          if (cell) cells.push(cell);
        }
      }
    }
  }

  const sorted = [...cells].sort((a, b) => a.margin - b.margin || b.playerTtk - a.playerTtk);
  return {
    cells,
    total: cells.length,
    passes: cells.filter((cell) => cell.wins === cell.total).length,
    totalBattles,
    wonBattles,
    worst: sorted[0] || null,
    worstCells: sorted.slice(0, 3),
    allPass: cells.length > 0 && cells.every((cell) => cell.wins === cell.total),
  };
}

export function compareCoefficient(model: RpgModel, from = 1, to = 2): CoefficientComparison {
  const fromMatrix = runGuaranteeMatrix({ ...model, config: { ...model.config, defenseCoefficient: from } });
  const toMatrix = runGuaranteeMatrix({ ...model, config: { ...model.config, defenseCoefficient: to } });
  const rows = model.classes.map((character) => {
    const fromCells = fromMatrix.cells.filter((cell) => cell.classId === character.id);
    const toCells = toMatrix.cells.filter((cell) => cell.classId === character.id);
    const fromMargin = fromCells.reduce((min, cell) => Math.min(min, cell.margin), Infinity);
    const toMargin = toCells.reduce((min, cell) => Math.min(min, cell.margin), Infinity);
    const safeFrom = Number.isFinite(fromMargin) ? fromMargin : 0;
    const safeTo = Number.isFinite(toMargin) ? toMargin : 0;
    return {
      classId: character.id,
      className: character.name,
      fromMargin: safeFrom,
      toMargin: safeTo,
      drop: safeFrom - safeTo,
    };
  }).sort((a, b) => b.drop - a.drop);
  return {
    from,
    to,
    rows,
    worstClass: rows[0] || null,
    fromWorst: fromMatrix.worst,
    toWorst: toMatrix.worst,
  };
}

export function equipmentForClass(model: RpgModel, classId: RpgClassId): RpgEquipment[] {
  return model.equipment.filter((item) => item.classId === classId);
}

export function buildPlayerStats(model: RpgModel, character: RpgClass, items: ItemStats[]): { base: RpgStat; gear: RpgStat; total: RpgStat; corrections: ClassCorrection } {
  const baseRaw = classBaseStats(character);
  const gearRaw = items.reduce((stats, item) => ({ hp: stats.hp + item.hp, def: stats.def + item.def, atk: stats.atk + item.atk }), { hp: 0, def: 0, atk: 0 });
  const corrections = character.corrections || { hp: 1, def: 1, atk: 1, damage: 1 };
  const correct = (value: number, multiplier: number) => Math.max(1, Math.round(value * multiplier));
  const base = { hp: correct(baseRaw.hp, corrections.hp), def: correct(baseRaw.def, corrections.def), atk: correct(baseRaw.atk, corrections.atk) };
  const gear = { hp: correct(gearRaw.hp, corrections.hp), def: correct(gearRaw.def, corrections.def), atk: correct(gearRaw.atk, corrections.atk) };
  return { base, gear, total: { hp: base.hp + gear.hp, def: base.def + gear.def, atk: base.atk + gear.atk }, corrections };
}

export function playerStats(model: RpgModel, character: RpgClass, items: ItemStats[]): RpgStat {
  const base = classBaseStats(character);
  return items.reduce((stats, item) => ({
    hp: stats.hp + item.hp,
    def: stats.def + item.def,
    atk: stats.atk + item.atk,
  }), base);
}

const STORAGE_KEY = 'planning.rpgModels.v1';

export function loadModels(): RpgModel[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createSeedModel()];
    const parsed = JSON.parse(raw) as RpgModel[];
    if (!Array.isArray(parsed) || !parsed.length) return [createSeedModel()];
    const models = parsed.map((model) => rebuildEquipment({
      ...createSeedModel(model.name || 'RPG 文本试炼'),
      ...model,
      config: { ...DEFAULT_CONFIG, ...model.config, baseSetBudget: Number(model.config?.baseSetBudget ?? 300), tierBudgetMultipliers: model.config?.tierBudgetMultipliers || { 1: 1, 2: 1.5, 3: 2 }, tierBudgets: { 1: Math.round(Number(model.config?.baseSetBudget ?? 300) * Number(model.config?.tierBudgetMultipliers?.[1] ?? 1)), 2: Math.round(Number(model.config?.baseSetBudget ?? 300) * Number(model.config?.tierBudgetMultipliers?.[2] ?? 1.5)), 3: Math.round(Number(model.config?.baseSetBudget ?? 300) * Number(model.config?.tierBudgetMultipliers?.[3] ?? 2)) }, monsterScales: (() => { const scales = model.config?.monsterScales; if (!scales) return { 1: 1, 2: 1.3, 3: 1.6 }; const values = Object.values(scales); return values.length === 3 && values.every((value) => Number(value) === 1) ? { 1: 1, 2: 1.3, 3: 1.6 } : scales; })() },
      classes: (model.classes?.length ? model.classes : DEFAULT_CLASSES).map((entry) => ({
        ...entry,
        corrections: {
          ...(DEFAULT_CLASSES.find((item) => item.id === entry.id)?.corrections || { hp: 1, def: 1, atk: 1, damage: 1 }),
          ...(entry.corrections || {}),
        },
      })),
      archetypes: model.archetypes?.length ? model.archetypes : DEFAULT_ARCHETYPES,
    }));
    // Old local data used a random seed id. Keep one canonical address for the
    // built-in RPG text model without duplicating the model.
    if (!models.some((model) => model.id === 'rpg-text')) {
      const seed = models.find((model) => model.name === 'RPG 文本试炼') || models[0];
      if (seed) seed.id = 'rpg-text';
    }
    return models;
  } catch {
    return [createSeedModel()];
  }
}

export function saveModels(models: RpgModel[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(models));
}
