/** 伤害、暴击、AV、取整与预算分配。算法与锁定表、sim/stage-coeffs-v1 对齐。 */

import { RULES, type SlotId } from './types.ts';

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

export function splitSetBudget(total: number): Record<SlotId, number> {
  const budget = Math.max(0, Math.floor(total));
  const base = Math.floor(budget / 3);
  const remainder = budget - base * 3;
  const result: Record<SlotId, number> = { helmet: base, armor: base, boots: base };
  const priority: SlotId[] = ['armor', 'helmet', 'boots'];
  for (let index = 0; index < remainder; index += 1) result[priority[index % 3]] += 1;
  return result;
}

export function critRate(crit: number): number {
  return Math.min(RULES.critRateCap, crit / (crit + RULES.critConstant));
}

export function baseDamage(atk: number, def: number, damageMult = 1): number {
  return Math.max(RULES.minDamage, Math.round((atk * damageMult * 100) / (100 + def * RULES.defenseK)));
}

export function critHitDamage(base: number): number {
  return Math.max(RULES.minDamage, Math.round(base * RULES.critDamage));
}

export function actionValue(spd: number): number {
  return RULES.actionValueScale / spd;
}

export function restHeal(current: number, maxHp: number): number {
  return Math.min(maxHp, current + Math.round(maxHp * RULES.restRatio));
}

export function formatCritRate(crit: number): string {
  return `${(critRate(crit) * 100).toFixed(1)}%`;
}

export type TurnActor = {
  actor: 'player' | 'monster';
  at: number;
  monIndex: number;
};

export function nextActor(
  playerNextAt: number,
  monsters: Array<{ hpLeft: number; nextAt: number; index: number }>,
): TurnActor {
  const living = monsters.filter((mon) => mon.hpLeft > 0);
  let actor: 'player' | 'monster' = 'player';
  let bestAt = playerNextAt;
  let monIndex = -1;
  for (const mon of living) {
    if (mon.nextAt < bestAt - 1e-12) {
      actor = 'monster';
      bestAt = mon.nextAt;
      monIndex = mon.index;
    } else if (Math.abs(mon.nextAt - bestAt) <= 1e-12) {
      if (actor !== 'player' && mon.index < monIndex) monIndex = mon.index;
    }
  }
  return { actor, at: bestAt, monIndex };
}
