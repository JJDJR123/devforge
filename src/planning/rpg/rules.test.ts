/** 规则验收。运行：pnpm test:rpg */

import {
  BAG_CAPACITY,
  CLASSES,
  COLORS,
  RULES,
  SAVE_KEY,
  SLOTS,
  STAGES,
  getArchetype,
  getClass,
  getStage,
  type ClassId,
  type ColorId,
  type Item,
  type StorageLike,
} from './types.ts';
import { allocateInteger, baseDamage, critHitDamage, critRate, restHeal } from './rules.ts';
import { allCatalogItems, buildPlayerStats, sameColorSet, sortBag } from './equipment.ts';
import {
  WAVE2_TEMPLATES,
  generateEncounter,
  isLegalWave2,
  monsterStats,
  rollDropPlan,
} from './encounters.ts';
import { startBattle, whoseTurn } from './battle.ts';
import {
  attack,
  canEquipLoot,
  canStoreLoot,
  continueFromRest,
  createRun,
  discardBagItem,
  discardPendingLoot,
  enterBattle,
  equipFromBag,
  equipPendingLoot,
  hasSave,
  loadRun,
  retryDefeat,
  saveRun,
  storePendingLoot,
  type RunState,
} from './game.ts';

const lines: string[] = [];
let passed = 0;
let failed = 0;

function log(text: string) {
  lines.push(text);
  console.log(text);
}

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function memoryStorage(): StorageLike & { keys: string[] } {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    get keys() {
      return [...map.keys()];
    },
  };
}

function runRpgRuleTests(): number {
  log('回合制小游戏规则测试');
  log(`时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}（Asia/Shanghai）`);
  log('');

  log('## 装备与面板');
  const catalog = allCatalogItems();
  const ids = catalog.map((item) => item.id);
  const unique = new Set(ids);
  check('162 件装备', catalog.length === 162, `得到 ${catalog.length}`);
  check('装备 ID 全部唯一', unique.size === 162, `唯一 ${unique.size}`);

  const panels: Array<[string, (typeof CLASSES)[number], ColorId, number, number, number, number, number]> = [
    ['战士赤红 v1', CLASSES[0], 'red', 1, 166, 117, 117, 27],
    ['法师湛蓝 v1', CLASSES[1], 'blue', 1, 112, 90, 226, 33],
    ['坦克赤红 v1', CLASSES[2], 'red', 1, 315, 129, 73, 27],
  ];
  for (const [name, character, color, tier, hp, def, atk, crit] of panels) {
    const { player } = sameColorSet(character, color, tier);
    const ok = player.hp === hp && player.def === def && player.atk === atk && player.crit === crit;
    check(
      `面板 ${name}`,
      ok,
      ok ? `${player.hp}/${player.def}/${player.atk}/${player.crit}` : `得到 ${player.hp}/${player.def}/${player.atk}/${player.crit}，期望 ${hp}/${def}/${atk}/${crit}`,
    );
  }

  const magePlayer = sameColorSet(getClass('mage'), 'blue', 1).player;
  check('法师基础生命按 ×0.95 取整', magePlayer.base.hp === Math.max(1, Math.round(magePlayer.baseRaw.hp * 0.95)));
  check('法师基础防御按 ×0.95 取整', magePlayer.base.def === Math.max(1, Math.round(magePlayer.baseRaw.def * 0.95)));
  check('法师装备生命按 ×0.95 取整', magePlayer.gear.hp === Math.max(1, Math.round(magePlayer.gearRaw.hp * 0.95)));
  check('法师基础攻击按 ×1.2 取整', magePlayer.base.atk === Math.max(1, Math.round(magePlayer.baseRaw.atk * 1.2)));
  check('法师伤害修正为 1', magePlayer.damageMult === 1);
  check('坦克伤害修正为 1.1', sameColorSet(getClass('tank'), 'red', 1).player.damageMult === 1.1);

  log('');
  log('## 伤害与暴击');
  check('坦克伤害含 1.1', baseDamage(100, 100, 1.1) === Math.max(1, Math.round((100 * 1.1 * 100) / (100 + 100))));
  check('法师伤害修正为 1，不额外乘系数', baseDamage(226, 90, 1) === Math.max(1, Math.round((226 * 100) / (100 + 90))));
  check('战士伤害修正为 1', baseDamage(117, 80, 1) === Math.max(1, Math.round((117 * 100) / (100 + 80))));
  check('伤害下限为 1', baseDamage(1, 100000, 1) === 1);
  check('暴击伤害下限为 1', critHitDamage(1) === Math.max(1, Math.round(1.5)));
  check('CRIT 0 → 0%', critRate(0) === 0);
  check('CRIT 100 → 50%', critRate(100) === 0.5);
  check('CRIT 300 → 75% 正好封顶', critRate(300) === 0.75);
  check('暴击率上限 75%', critRate(10_000) === 0.75);
  check('allocateInteger 余数分配可复现', allocateInteger([1, 1, 1], 4).join(',') === '2,1,1');

  log('');
  log('## 关卡系数与怪物');
  const s7 = getStage(7);
  check('第 7 关系数 16/0.75/3', s7.hpCoeff === 16 && s7.atkCoeff === 0.75 && s7.defCoeff === 3);
  check('第 7 关掉落仍为 v6', s7.dropTier === 6);
  check('第 6 关攻击为 0.85（与第 7 关区分）', getStage(6).atkCoeff === 0.85);

  const assassin = getArchetype('assassin');
  const eliteAssassin = monsterStats(assassin, s7, true, false);
  const finalAssassin = monsterStats(assassin, s7, true, true);
  const normalAssassin = monsterStats(assassin, s7, false, false);
  check('精英生命 ×1.2', eliteAssassin.hp === Math.round(120 * 0.8 * 16 * 1.2), `${eliteAssassin.hp}`);
  check('最终战生命 ×1.2×1.1', finalAssassin.hp === Math.round(120 * 0.8 * 16 * 1.2 * 1.1), `${finalAssassin.hp}`);
  check('最终战防御 ×1.2×1.1', finalAssassin.def === Math.round(20 * 0.7 * 3 * 1.2 * 1.1));
  check('最终战攻击使用 0.75 再 ×1.2×1.1', finalAssassin.atk === Math.round(24 * 1.3 * 0.75 * 1.2 * 1.1));
  check('精英速度不乘', eliteAssassin.spd === assassin.spd && eliteAssassin.spd === normalAssassin.spd);
  check('最终战速度不乘', finalAssassin.spd === assassin.spd);

  const trollFinal = monsterStats(getArchetype('troll'), s7, true, true);
  check('巨魔最终战速度仍为 14', trollFinal.spd === 14);
  check('规划书 13.2 未自行加攻（第 7 关 atkCoeff 保持 0.75）', STAGES[6].atkCoeff === 0.75 && RULES.finalBossStatMult === 1.1);

  log('');
  log('## 编制');
  check(
    '第 2 小结合法模板不含两只巨魔',
    WAVE2_TEMPLATES.every((tpl) => tpl.filter((id) => id === 'troll').length <= 1),
  );

  let wave1Bad = 0;
  let wave2Bad = 0;
  let wave3Bad = 0;
  const wave2SlotCounts = new Set<number>();
  const wave3Others = new Set<string>();
  const samples = 400;
  for (let i = 0; i < samples; i += 1) {
    const seed = `test-enc-${i}`;
    for (let stage = 1; stage <= 7; stage += 1) {
      const w1 = generateEncounter(seed, stage, 1);
      const ok1 =
        w1.monsters.length === 2 &&
        w1.slotCount === 2 &&
        w1.monsters.every((mon) => mon.id === 'assassin' || mon.id === 'goblin-mage') &&
        w1.monsters.every((mon) => !mon.elite && !mon.finalBoss);
      if (!ok1) wave1Bad += 1;

      const w2 = generateEncounter(seed, stage, 2);
      wave2SlotCounts.add(w2.slotCount);
      const ok2 =
        isLegalWave2(w2.monsters) &&
        (w2.slotCount === 2 || w2.slotCount === 3) &&
        w2.monsters.every((mon) => !mon.elite && !mon.finalBoss) &&
        w2.monsters.filter((mon) => mon.id === 'troll').length <= 1;
      if (!ok2) wave2Bad += 1;

      const w3 = generateEncounter(seed, stage, 3);
      const trolls = w3.monsters.filter((mon) => mon.id === 'troll');
      const others = w3.monsters.filter((mon) => mon.id !== 'troll');
      others.forEach((mon) => wave3Others.add(mon.id));
      const expectFinal = stage === 7;
      const ok3 =
        w3.monsters.length === 2 &&
        trolls.length === 1 &&
        others.length === 1 &&
        (others[0].id === 'assassin' || others[0].id === 'goblin-mage') &&
        w3.slotCount === 3 &&
        w3.monsters.every((mon) => mon.elite) &&
        w3.finalBattle === expectFinal &&
        w3.monsters.every((mon) => mon.finalBoss === expectFinal) &&
        w3.monsters.every((mon) => mon.spd === getArchetype(mon.id).spd);
      if (!ok3) wave3Bad += 1;
    }
  }
  check(`第 1 小结只有 2 只小怪（${samples} 种子 ×7 关）`, wave1Bad === 0, wave1Bad ? `违规 ${wave1Bad}` : '全部合规');
  check(
    '第 2 小结只出现合法 2/3 位编制',
    wave2Bad === 0 && wave2SlotCounts.has(2) && wave2SlotCounts.has(3),
    `违规 ${wave2Bad}，位数 ${[...wave2SlotCounts].join(',')}`,
  );
  check(
    '第 3 小结永远是巨魔精英+另一只精英',
    wave3Bad === 0,
    wave3Bad ? `违规 ${wave3Bad}` : `另一只为 ${[...wave3Others].join(',')}`,
  );
  check('第 3 小结会出现刺客或法师怪精英', wave3Others.has('assassin') && wave3Others.has('goblin-mage'));
  check('编制采样中未出现三只精英含巨魔或两只巨魔', wave1Bad + wave2Bad + wave3Bad === 0);

  const illegal = isLegalWave2(['assassin', 'goblin-mage', 'troll'])
    || isLegalWave2(['troll', 'troll'])
    || isLegalWave2(['troll', 'assassin', 'assassin']);
  check('校验函数拒绝四位编制与双巨魔', illegal === false);

  log('');
  log('## 背包、掉落、重试与存档');
  check('存档 key 为 planning.rpgGame.v1', SAVE_KEY === 'planning.rpgGame.v1');

  const dropClasses = new Set<string>();
  let wrongClass = 0;
  for (const classId of ['warrior', 'mage', 'tank'] as ClassId[]) {
    for (let i = 0; i < 80; i += 1) {
      for (let stage = 1; stage <= 7; stage += 1) {
        const plan = rollDropPlan(`drop-${classId}-${i}`, stage, 3, classId);
        if (!plan.willDrop || !plan.item) {
          wrongClass += 1;
          continue;
        }
        dropClasses.add(plan.item.classId);
        if (plan.item.classId !== classId) wrongClass += 1;
        if (plan.item.tier !== getStage(stage).dropTier) wrongClass += 1;
      }
    }
  }
  check('第 3 小结必然掉落且职业/品级正确', wrongClass === 0 && dropClasses.size === 3, `职业 ${[...dropClasses].join(',')}`);

  const storage = memoryStorage();
  let run = createRun({ classId: 'warrior', color: 'red', seed: 'bag-test-seed', startedAt: 1_000 });
  const fillerClass = getClass('warrior');
  const forcedLoot = rollDropPlan('bag-test-seed', 1, 3, 'warrior').item;
  run = {
    ...run,
    status: 'loot',
    pendingLoot: forcedLoot,
    bag: Array.from({ length: BAG_CAPACITY }, (_, i) => {
      const color = COLORS[i % 3];
      const slot = SLOTS[i % 3];
      const item = sameColorSet(fillerClass, color, 2).items[SLOTS.indexOf(slot)];
      return { ...item, uid: `fill-${i}` };
    }),
  };
  check('背包满时不能存包', canStoreLoot(run) === false);
  check('背包满时不能装备掉落', canEquipLoot(run) === false);
  const blockedStore = storePendingLoot(run);
  const blockedEquip = equipPendingLoot(run);
  check(
    '存包在满包时被拒绝且背包仍为 10',
    blockedStore.bag.length === 10 && blockedStore.status === 'loot' && Boolean(blockedStore.pendingLoot),
  );
  check(
    '装备掉落在满包时被拒绝，旧装备仍在身上',
    blockedEquip.status === 'loot'
      && blockedEquip.equipped.helmet.uid === run.equipped.helmet.uid
      && blockedEquip.bag.length === 10,
  );

  const afterDiscard = discardBagItem(run, run.bag[0].uid || '');
  check(
    '先丢弃背包物品后可以腾位',
    afterDiscard.bag.length === 9 && canStoreLoot(afterDiscard) && canEquipLoot(afterDiscard),
  );
  const stored = storePendingLoot(afterDiscard);
  check('腾位后存包成功', stored.bag.length === 10 && stored.status === 'rest' && !stored.pendingLoot);

  const restSwap = createRun({ classId: 'mage', color: 'blue', seed: 'swap-seed', startedAt: 1 });
  const extra: Item = { ...sameColorSet(getClass('mage'), 'red', 2).items[0], uid: 'bag-helm' };
  const restState: RunState = { ...restSwap, status: 'rest', bag: [extra], restHealed: true };
  const swapped = equipFromBag(restState, 'bag-helm');
  check(
    '休息换装是替换而非留下空槽',
    SLOTS.every((slot) => Boolean(swapped.equipped[slot])) && swapped.bag.length === 1,
  );
  check('被替换的装备回到背包', swapped.bag[0].uid === restSwap.equipped.helmet.uid);

  const sorted = sortBag([
    { ...extra, uid: 'a', tier: 1, slot: 'boots', color: 'blue' },
    { ...extra, uid: 'b', tier: 3, slot: 'helmet', color: 'red' },
    { ...extra, uid: 'c', tier: 3, slot: 'helmet', color: 'blue' },
  ]);
  check(
    '背包排序：品级降序 → 部位 → 颜色',
    sorted.map((item) => item.uid).join('') === 'bca'
      || (sorted[0].tier === 3 && sorted[0].slot === 'helmet' && sorted[0].color === 'red' && sorted[1].color === 'blue' && sorted[2].tier === 1),
  );

  let fight = createRun({ classId: 'tank', color: 'green', seed: 'retry-drop-seed', startedAt: 2 });
  const planned = rollDropPlan(fight.seed, 1, 1, 'tank');
  fight = { ...fight, hp: 12, waveStartHp: 12, dropPlan: planned };
  fight = enterBattle(fight);
  fight = {
    ...fight,
    status: 'defeat',
    hp: 0,
    battle: fight.battle
      ? { ...fight.battle, status: 'defeat', player: { ...fight.battle.player, hp: 0 } }
      : fight.battle,
  };
  const retried = retryDefeat(fight);
  const panelHp = buildPlayerStats(getClass('tank'), Object.values(retried.equipped)).hp;
  check('失败重试后满血', retried.hp === panelHp && retried.status === 'map');
  check('失败重试保留装备和背包', retried.equipped.helmet.uid === fight.equipped.helmet.uid);
  check(
    '失败重试不重新掷掉落',
    Boolean(retried.dropPlan)
      && retried.dropPlan!.willDrop === planned.willDrop
      && ((planned.item == null && retried.dropPlan!.item == null) || retried.dropPlan!.item?.uid === planned.item?.uid),
  );

  saveRun(retried, storage);
  check('存档写入 planning.rpgGame.v1', storage.keys.length === 1 && storage.keys[0] === SAVE_KEY && hasSave(storage));
  const loaded = loadRun(storage);
  check('读档后可续关', Boolean(loaded) && loaded!.seed === retried.seed && loaded!.stage === 1 && loaded!.classId === 'tank');
  check('不会写入旧工作台 key', storage.getItem('planning.rpgModels.v1') == null);

  let dropRun = createRun({ classId: 'mage', color: 'blue', seed: 'loot-class-seed', startedAt: 3 });
  dropRun = {
    ...dropRun,
    status: 'loot',
    pendingLoot: rollDropPlan('force-mage-drop', 4, 3, 'mage').item,
  };
  check('开局掉落职业不会给错职业', dropRun.pendingLoot?.classId === 'mage' && dropRun.pendingLoot?.tier === 4);
  check('休息回血为最大生命的 30% 并封顶', restHeal(100, 200) === 160 && restHeal(190, 200) === 200);

  log('');
  log('## 战斗次序');
  const tiePlayer = { hp: 200, atk: 50, def: 50, spd: 20, crit: 0, damageMult: 1, className: '战士' };
  const tieMonsters = [
    { id: 'a', name: 'A', displayName: 'A', hp: 10, def: 1, atk: 1, spd: 20, index: 0 },
    { id: 'b', name: 'B', displayName: 'B', hp: 10, def: 1, atk: 1, spd: 20, index: 1 },
  ];
  const tieBattle = startBattle(tiePlayer, tieMonsters, 200, { seed: 'tie', stage: 1, wave: 1, retry: 0 });
  check('相同 AV 时玩家优先', whoseTurn(tieBattle).actor === 'player');

  log('');
  log('## 流程烟测');
  let smoke = createRun({ classId: 'warrior', color: 'red', seed: 'smoke-run', startedAt: 4 });
  let steps = 0;
  let smokeOk = true;
  let reason = '';
  while (smoke.status !== 'victory' && steps < 5000) {
    steps += 1;
    if (smoke.status === 'map') {
      smoke = enterBattle(smoke);
      if (smoke.battle) {
        smoke = {
          ...smoke,
          battle: {
            ...smoke.battle,
            player: { ...smoke.battle.player, atk: 99999, def: 99999, hp: 99999, maxHp: 99999, crit: 0, damageMult: 1 },
          },
          hp: Math.max(smoke.hp, 1),
        };
      }
      continue;
    }
    if (smoke.status === 'battle') {
      const before = smoke.battle?.actionCount ?? 0;
      smoke = attack(smoke);
      if (smoke.status === 'battle' && smoke.battle && smoke.battle.actionCount === before) {
        smokeOk = false;
        reason = '攻击没有推进行动';
        break;
      }
      continue;
    }
    if (smoke.status === 'loot') {
      if (canStoreLoot(smoke)) smoke = storePendingLoot(smoke);
      else if (canEquipLoot(smoke)) smoke = equipPendingLoot(smoke);
      else smoke = discardPendingLoot(smoke);
      continue;
    }
    if (smoke.status === 'rest') {
      smoke = continueFromRest(smoke);
      continue;
    }
    if (smoke.status === 'defeat') {
      smokeOk = false;
      reason = '被超高攻防的测试角色打败了';
      break;
    }
  }
  check('测试角色可按 7 关 ×3 小结完整走到通关', smokeOk && smoke.status === 'victory', smokeOk ? `状态机步数 ${steps}` : reason);
  check('通关时位于第 7 关第 3 小结', smoke.stage === 7 && smoke.wave === 3);

  log('');
  log(`合计：通过 ${passed}，失败 ${failed}`);
  log(failed > 0 ? '结果：未通过' : '结果：全部通过');
  return failed;
}

const argv = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? [];
const invokedDirectly = argv[1]?.includes('rules.test.ts');
if (invokedDirectly) {
  const result = runRpgRuleTests();
  if (result > 0) {
    throw new Error(`回合制小游戏规则测试未通过：${result}`);
  }
}
