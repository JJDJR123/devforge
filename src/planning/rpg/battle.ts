/** 多单位行动条战斗。玩家手动出手；怪物自动攻击并结算到下一次玩家行动。 */

import { RULES } from './types.ts';
import { createRng } from './rng.ts';
import { actionValue, baseDamage, critHitDamage, critRate, nextActor } from './rules.ts';

export type BattleLogLine = {
  type: 'system' | 'monster' | 'player';
  text: string;
  actor?: string;
  target?: string;
  damage?: number;
  crit?: boolean;
};

export type BattleMonster = {
  id?: string;
  name?: string;
  displayName?: string;
  hp: number;
  def: number;
  atk: number;
  spd: number;
  index: number;
  elite?: boolean;
  finalBoss?: boolean;
  hpLeft: number;
  nextAt: number;
  slots?: number;
  short?: string;
};

export type BattlePlayer = {
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  damageMult: number;
  className?: string;
};

export type BattleStatus = 'active' | 'defeat' | 'win';
export type BattleReason = 'timeout' | 'dead' | 'clear';

export type BattleState = {
  player: BattlePlayer;
  monsters: BattleMonster[];
  playerNextAt: number;
  targetIndex: number;
  actionCount: number;
  log: BattleLogLine[];
  status: BattleStatus;
  reason?: BattleReason;
  seed: string;
  stage: number;
  wave: number;
  retry: number;
  critCursor: number;
  stats: { playerActions: number; monsterActions: number; damage: number; crits: number };
};

export type BattleSpawn = {
  id?: string;
  name?: string;
  displayName?: string;
  hp: number;
  def: number;
  atk: number;
  spd: number;
  index?: number;
  elite?: boolean;
  finalBoss?: boolean;
  slots?: number;
  short?: string;
};

export type CombatantInput = {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  damageMult?: number;
  className?: string;
};

export type BattleOptions = {
  seed?: string;
  stage?: number;
  wave?: number;
  retry?: number;
};

export function createBattle(
  player: CombatantInput,
  monsters: BattleSpawn[],
  currentHp?: number,
  opts: BattleOptions = {},
): BattleState {
  const hp = Math.max(0, currentHp ?? player.hp);
  const living: BattleMonster[] = monsters.map((mon, index) => ({
    ...mon,
    index: mon.index ?? index,
    hpLeft: mon.hp,
    nextAt: actionValue(mon.spd),
  }));
  return {
    player: {
      hp,
      maxHp: player.hp,
      atk: player.atk,
      def: player.def,
      spd: player.spd,
      crit: player.crit,
      damageMult: player.damageMult ?? 1,
      className: player.className,
    },
    monsters: living,
    playerNextAt: actionValue(player.spd),
    targetIndex: firstLivingIndex(living),
    actionCount: 0,
    log: [],
    status: hp <= 0 ? 'defeat' : 'active',
    seed: opts.seed ?? 'battle',
    stage: opts.stage ?? 0,
    wave: opts.wave ?? 0,
    retry: opts.retry ?? 0,
    critCursor: 0,
    stats: { playerActions: 0, monsterActions: 0, damage: 0, crits: 0 },
  };
}

export function firstLivingIndex(monsters: BattleMonster[]): number {
  const found = monsters.find((mon) => mon.hpLeft > 0);
  return found ? found.index : -1;
}

export function livingMonsters(battle: BattleState): BattleMonster[] {
  return battle.monsters.filter((mon) => mon.hpLeft > 0);
}

export function retarget(battle: BattleState): BattleState {
  const current = battle.monsters[battle.targetIndex];
  if (current && current.hpLeft > 0) return battle;
  return { ...battle, targetIndex: firstLivingIndex(battle.monsters) };
}

export function selectTarget(battle: BattleState, index: number): BattleState {
  const mon = battle.monsters[index];
  if (!mon || mon.hpLeft <= 0 || battle.status !== 'active') return battle;
  return { ...battle, targetIndex: index };
}

export function nextCritRoll(battle: BattleState): { roll: number; critCursor: number } {
  const rng = createRng(battle.seed, 'crit', battle.stage, battle.wave, battle.retry, battle.critCursor);
  return { roll: rng(), critCursor: battle.critCursor + 1 };
}

export type TimelineEntry = {
  key: string;
  name: string;
  isPlayer: boolean;
  index: number;
};

export function previewTimeline(battle: BattleState, count = 5): TimelineEntry[] {
  if (battle.status !== 'active') return [];
  const units = [
    { key: 'player', name: '你', isPlayer: true, nextAt: battle.playerNextAt, spd: battle.player.spd, index: -1 },
    ...livingMonsters(battle).map((mon) => ({
      key: `m${mon.index}`,
      name: mon.displayName || mon.name || '怪物',
      isPlayer: false,
      nextAt: mon.nextAt,
      spd: mon.spd,
      index: mon.index,
    })),
  ];
  const preview: TimelineEntry[] = [];
  for (let step = 0; step < count && units.length > 0; step += 1) {
    let best = units[0];
    for (const unit of units) {
      if (unit.nextAt < best.nextAt - 1e-12) best = unit;
      else if (Math.abs(unit.nextAt - best.nextAt) <= 1e-12) {
        if (best.isPlayer) continue;
        if (unit.isPlayer || unit.index < best.index) best = unit;
      }
    }
    preview.push({
      key: `${best.key}-${step}`,
      name: best.name,
      isPlayer: best.isPlayer,
      index: best.index,
    });
    best.nextAt += actionValue(best.spd);
  }
  return preview;
}

export function whoseTurn(battle: BattleState): { actor: 'player' | 'monster' | 'none'; monIndex: number; at?: number } {
  if (battle.status !== 'active') return { actor: 'none', monIndex: -1 };
  return nextActor(battle.playerNextAt, battle.monsters);
}

export function applyTimeoutIfNeeded(battle: BattleState): BattleState {
  if (battle.status !== 'active') return battle;
  if (battle.actionCount >= RULES.actionLimit && livingMonsters(battle).length > 0 && battle.player.hp > 0) {
    return finishDefeat({ ...battle }, 'timeout');
  }
  return battle;
}

function finishDefeat(battle: BattleState, reason: BattleReason): BattleState {
  return {
    ...battle,
    status: 'defeat',
    reason,
    player: { ...battle.player, hp: Math.max(0, battle.player.hp) },
    log: [
      ...battle.log,
      {
        type: 'system',
        text: reason === 'timeout' ? `行动达到 ${RULES.actionLimit} 次，战斗超时失败。` : '你被击败了。',
      },
    ],
  };
}

function finishWin(battle: BattleState): BattleState {
  return {
    ...battle,
    status: 'win',
    reason: 'clear',
    targetIndex: -1,
    log: [...battle.log, { type: 'system', text: '战斗胜利。' }],
  };
}

export function resolveMonsterTurns(battle: BattleState): BattleState {
  let current = battle;
  while (current.status === 'active') {
    current = applyTimeoutIfNeeded(current);
    if (current.status !== 'active') break;
    const turn = whoseTurn(current);
    if (turn.actor === 'player') break;
    current = performMonsterAttack(current, turn.monIndex);
  }
  return current;
}

export function performMonsterAttack(battle: BattleState, monIndex: number): BattleState {
  const mon = battle.monsters[monIndex];
  if (!mon || mon.hpLeft <= 0) return battle;
  const dmg = baseDamage(mon.atk, battle.player.def, 1);
  const hp = battle.player.hp - dmg;
  const monsters = battle.monsters.map((item) =>
    item.index === monIndex ? { ...item, nextAt: item.nextAt + actionValue(item.spd) } : item,
  );
  const name = mon.displayName || mon.name || '怪物';
  const next: BattleState = {
    ...battle,
    monsters,
    player: { ...battle.player, hp },
    actionCount: battle.actionCount + 1,
    stats: { ...battle.stats, monsterActions: battle.stats.monsterActions + 1 },
    log: [
      ...battle.log,
      {
        type: 'monster',
        actor: name,
        target: '你',
        damage: dmg,
        crit: false,
        text: `${name} 对你造成 ${dmg} 点伤害。`,
      },
    ],
  };
  if (hp <= 0) return finishDefeat({ ...next, player: { ...next.player, hp: 0 } }, 'dead');
  return applyTimeoutIfNeeded(next);
}

export function performPlayerAttack(battle: BattleState): BattleState {
  if (battle.status !== 'active') return battle;
  let current = applyTimeoutIfNeeded(battle);
  if (current.status !== 'active') return current;
  const turn = whoseTurn(current);
  if (turn.actor !== 'player') return resolveMonsterTurns(current);

  current = retarget(current);
  const target = current.monsters[current.targetIndex];
  if (!target || target.hpLeft <= 0) return current;

  const { roll, critCursor } = nextCritRoll(current);
  const rate = critRate(current.player.crit);
  const isCrit = roll < rate;
  const base = baseDamage(current.player.atk, target.def, current.player.damageMult);
  const dmg = isCrit ? critHitDamage(base) : base;
  const monsters = current.monsters.map((mon) =>
    mon.index === target.index ? { ...mon, hpLeft: Math.max(0, mon.hpLeft - dmg) } : mon,
  );
  const targetName = target.displayName || target.name || '怪物';
  const text = isCrit
    ? `你对 ${targetName} 造成 ${dmg} 点伤害（暴击）。`
    : `你对 ${targetName} 造成 ${dmg} 点伤害。`;
  let next: BattleState = {
    ...current,
    monsters,
    playerNextAt: current.playerNextAt + actionValue(current.player.spd),
    actionCount: current.actionCount + 1,
    critCursor,
    stats: {
      ...current.stats,
      playerActions: current.stats.playerActions + 1,
      damage: current.stats.damage + dmg,
      crits: current.stats.crits + (isCrit ? 1 : 0),
    },
    log: [
      ...current.log,
      {
        type: 'player',
        actor: '你',
        target: targetName,
        damage: dmg,
        crit: isCrit,
        text,
      },
    ],
  };
  next = retarget(next);
  if (livingMonsters(next).length === 0) return finishWin(next);
  next = applyTimeoutIfNeeded(next);
  if (next.status !== 'active') return next;
  return resolveMonsterTurns(next);
}

export function startBattle(
  player: CombatantInput,
  monsters: BattleSpawn[],
  currentHp?: number,
  opts: BattleOptions = {},
): BattleState {
  return resolveMonsterTurns(createBattle(player, monsters, currentHp, opts));
}
