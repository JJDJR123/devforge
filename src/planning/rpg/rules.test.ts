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
import { createRng, pick } from './rng.ts';
import { allocateInteger, baseDamage, critHitDamage, critRate } from './rules.ts';
import { allCatalogItems, applyItemAffix, buildPlayerStats, calculateItemStats, emptyEquipped, makeItem, referencePanelFor, sameColorSet, sortBag } from './equipment.ts';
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
  continueChain,
  continueFromRest,
  createRun,
  emptyStats,
  discardBagItem,
  discardPendingLoot,
  enterBattle,
  enterNode,
  enterStage,
  canEnterStage,
  equipFromBag,
  equipPendingLoot,
  frontier,
  canEnter,
  hasSave,
  hydrateState,
  loadRun,
  playerPanel,
  returnToMap,
  saveRun,
  storePendingLoot,
  SAVE_VERSION,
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

const nakedWarrior = buildPlayerStats(getClass('warrior'), []);
const nakedMage = buildPlayerStats(getClass('mage'), []);
const nakedTank = buildPlayerStats(getClass('tank'), []);
check('裸装战士只用职业基础', nakedWarrior.hp === 40 && nakedWarrior.def === 30 && nakedWarrior.atk === 30 && nakedWarrior.crit === 0 && nakedWarrior.gear.hp === 0);
check('裸装法师不吃空装备 +1', nakedMage.hp === 29 && nakedMage.def === 19 && nakedMage.atk === 60 && nakedMage.crit === 0 && nakedMage.gear.hp === 0);
check('裸装坦克不吃空装备 +1', nakedTank.hp === 90 && nakedTank.def === 33 && nakedTank.atk === 10 && nakedTank.crit === 0);
check('开局不带装备且暴击为 0', (() => {
  const run = createRun({ classId: 'warrior', seed: 'naked', startedAt: 1 });
  return SLOTS.every((slot) => run.equipped[slot] == null) && run.hp === 40 && playerPanel(run).crit === 0;
})());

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
  const lockedCoeffs: Array<[number, number, number, number]> = [
    [1, 0.6, 0.08, 1],
    [2, 3, 0.2, 1.25],
    [3, 5.5, 0.46, 1.5],
    [4, 7.5, 0.62, 2],
    [5, 11, 0.7, 2.5],
    [6, 13, 0.85, 3],
    [7, 16, 0.85, 3],
  ];
  check('关卡系数与锁定 v2 一致', lockedCoeffs.every(([stage, hp, atk, def]) => {
    const row = getStage(stage);
    return row.hpCoeff === hp && row.atkCoeff === atk && row.defCoeff === def;
  }));
  const s7 = getStage(7);
  check('第 7 关系数 16/0.85/3', s7.hpCoeff === 16 && s7.atkCoeff === 0.85 && s7.defCoeff === 3);
  check('第 7 关掉落仍为 v6', s7.dropTier === 6);
  check('第 6 关生命 13、攻击 0.85', getStage(6).hpCoeff === 13 && getStage(6).atkCoeff === 0.85);

  const assassin = getArchetype('assassin');
  const eliteAssassin = monsterStats(assassin, s7, true, false);
  const finalAssassin = monsterStats(assassin, s7, true, true);
  const normalAssassin = monsterStats(assassin, s7, false, false);
  check('精英生命 ×1.2', eliteAssassin.hp === Math.round(120 * 0.8 * 16 * 1.2), `${eliteAssassin.hp}`);
  check('最终战生命 ×1.2×1.1', finalAssassin.hp === Math.round(120 * 0.8 * 16 * 1.2 * 1.1), `${finalAssassin.hp}`);
  check('最终战防御 ×1.2×1.1', finalAssassin.def === Math.round(20 * 0.7 * 3 * 1.2 * 1.1));
  check('最终战攻击使用 0.85 再 ×1.2×1.1', finalAssassin.atk === Math.round(24 * 1.3 * 0.85 * 1.2 * 1.1), `${finalAssassin.atk}`);
  check('精英速度不乘', eliteAssassin.spd === assassin.spd && eliteAssassin.spd === normalAssassin.spd);
  check('最终战速度不乘', finalAssassin.spd === assassin.spd);

  const trollFinal = monsterStats(getArchetype('troll'), s7, true, true);
  check('巨魔最终战速度仍为 14', trollFinal.spd === 14);
  check('锁定 v2 之外不再自行加攻', STAGES[6].atkCoeff === 0.85 && RULES.finalBossStatMult === 1.1 && getStage(6).atkCoeff === 0.85);

  const snapshots: Record<number, Record<string, string>> = {
    1: { 'assassin': '58/2/14', 'assassin-elite': '69/3/17', 'goblin-mage': '50/3/12', 'goblin-mage-elite': '60/3/14', 'troll': '108/2/24', 'troll-elite': '130/2/29' },
    2: { 'assassin': '288/6/18', 'assassin-elite': '346/7/21', 'goblin-mage': '252/7/15', 'goblin-mage-elite': '302/9/18', 'troll': '540/4/30', 'troll-elite': '648/5/36' },
    3: { 'assassin': '528/14/21', 'assassin-elite': '634/17/25', 'goblin-mage': '462/17/18', 'goblin-mage-elite': '554/20/22', 'troll': '990/10/36', 'troll-elite': '1188/12/43' },
    4: { 'assassin': '720/19/28', 'assassin-elite': '864/23/34', 'goblin-mage': '630/22/24', 'goblin-mage-elite': '756/27/29', 'troll': '1350/13/48', 'troll-elite': '1620/16/58' },
    5: { 'assassin': '1056/22/35', 'assassin-elite': '1267/26/42', 'goblin-mage': '924/25/30', 'goblin-mage-elite': '1109/30/36', 'troll': '1980/15/60', 'troll-elite': '2376/18/72' },
    6: { 'assassin': '1248/27/42', 'assassin-elite': '1498/32/50', 'goblin-mage': '1092/31/36', 'goblin-mage-elite': '1310/37/43', 'troll': '2340/18/72', 'troll-elite': '2808/22/86' },
    7: { 'assassin': '1536/27/42', 'assassin-elite': '1843/32/50', 'assassin-final': '2028/35/55', 'goblin-mage': '1344/31/36', 'goblin-mage-elite': '1613/37/43', 'goblin-mage-final': '1774/40/48', 'troll': '2880/18/72', 'troll-elite': '3456/22/86', 'troll-final': '3802/24/95' },
  };
  let snapshotBad = 0;
  for (const [stageText, row] of Object.entries(snapshots)) {
    const stage = Number(stageText);
    const coeffs = getStage(stage);
    for (const id of ['assassin', 'goblin-mage', 'troll'] as const) {
      const normal = monsterStats(getArchetype(id), coeffs, false, false);
      const elite = monsterStats(getArchetype(id), coeffs, true, false);
      const normalKey = `${normal.hp}/${normal.atk}/${normal.def}`;
      const eliteKey = `${elite.hp}/${elite.atk}/${elite.def}`;
      if (normalKey !== row[id] || eliteKey !== row[`${id}-elite`]) snapshotBad += 1;
      if (normal.spd !== getArchetype(id).spd || elite.spd !== getArchetype(id).spd) snapshotBad += 1;
      if (stage === 7) {
        const finalMon = monsterStats(getArchetype(id), coeffs, true, true);
        if (`${finalMon.hp}/${finalMon.atk}/${finalMon.def}` !== row[`${id}-final`] || finalMon.spd !== getArchetype(id).spd) snapshotBad += 1;
      }
    }
  }
  check('锁定表怪物快照（生命/攻击/防御）', snapshotBad === 0, snapshotBad ? `偏差 ${snapshotBad}` : '1–7 关对齐');

  log('');
  log('## A 方案：按职业参考面板生成怪物');
  let v3Bad = 0;
  let v3Checks = 0;
  let classStatsDiffer = false;
  for (const classId of ['warrior', 'mage', 'tank'] as ClassId[]) {
    for (let stage = 1; stage <= 7; stage += 1) {
      const reference = referencePanelFor(classId, stage);
      for (let wave = 1; wave <= 3; wave += 1) {
        const encounter = generateEncounter('v3-test', stage, wave, classId);
        for (const mon of encounter.monsters) {
          const percent = baseDamage(mon.atk, reference.def) / reference.hp;
          v3Checks += 1;
          if (percent < 0.07 || percent > 0.16) v3Bad += 1;
        }
        if (classId === 'warrior' && stage === 1 && wave === 1) {
          const mageEncounter = generateEncounter('v3-test', 1, 1, 'mage');
          classStatsDiffer = encounter.monsters[0]?.atk !== mageEncounter.monsters[0]?.atk;
        }
      }
    }
  }
  check('A 方案每击占参考生命 7%–16%', v3Bad === 0, v3Bad ? `偏差 ${v3Bad}/${v3Checks}` : `${v3Checks} 个怪物`);
  check('A 方案怪物随职业变化', classStatsDiffer);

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
  log('## 背包、掉落、死亡与存档');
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
  let run = createRun({ classId: 'warrior', seed: 'bag-test-seed', startedAt: 1_000 });
  const fillerClass = getClass('warrior');
  const forcedLoot = rollDropPlan('bag-test-seed', 1, 3, 'warrior').item;
  if (!forcedLoot) throw new Error('第 3 小结应掉落');
  const worn = { ...makeItem('warrior', 'red', forcedLoot.slot, 1, 'worn-piece') };
  run = {
    ...run,
    status: 'loot',
    wave: 3,
    replaying: false,
    pendingLoot: forcedLoot,
    equipped: { ...emptyEquipped(), [forcedLoot.slot]: worn },
    bag: Array.from({ length: BAG_CAPACITY }, (_, i) => {
      const color = COLORS[i % 3];
      const slot = SLOTS[i % 3];
      const item = sameColorSet(fillerClass, color, 2).items[SLOTS.indexOf(slot)];
      return { ...item, uid: `fill-${i}` };
    }),
  };
  check('背包满时不能存包', canStoreLoot(run) === false);
  check('背包满时不能替换身上的装备', canEquipLoot(run) === false);
  const openSlot = { ...run, equipped: emptyEquipped() };
  check('空部位在背包满时仍可直接装备', canEquipLoot(openSlot) === true);
  const equippedOpen = equipPendingLoot(openSlot);
  check(
    '空部位装备不销毁背包',
    equippedOpen.equipped[forcedLoot.slot]?.uid === forcedLoot.uid && equippedOpen.bag.length === 10,
  );
  const blockedStore = storePendingLoot(run);
  const blockedEquip = equipPendingLoot(run);
  check(
    '存包在满包时被拒绝且背包仍为 10',
    blockedStore.bag.length === 10 && blockedStore.status === 'loot' && Boolean(blockedStore.pendingLoot),
  );
  check(
    '装备掉落在满包时被拒绝，旧装备仍在身上',
    blockedEquip.status === 'loot'
      && blockedEquip.equipped[forcedLoot.slot]?.uid === worn.uid
      && blockedEquip.bag.length === 10,
  );

  const afterDiscard = discardBagItem(run, run.bag[0].uid || '');
  check(
    '先丢弃背包物品后可以腾位',
    afterDiscard.bag.length === 9 && canStoreLoot(afterDiscard) && canEquipLoot(afterDiscard),
  );
  const stored = storePendingLoot(afterDiscard);
  check('腾位后存包成功', stored.bag.length === 10 && stored.status === 'rest' && !stored.pendingLoot && stored.hp === playerPanel(stored).hp);

  const restSwap = createRun({ classId: 'mage', seed: 'swap-seed', startedAt: 1 });
  const wornHelm = { ...sameColorSet(getClass('mage'), 'blue', 1).items[0], uid: 'worn-helm' };
  const extra: Item = { ...sameColorSet(getClass('mage'), 'red', 2).items[0], uid: 'bag-helm' };
  const restState: RunState = {
    ...restSwap,
    status: 'rest',
    equipped: { ...emptyEquipped(), helmet: wornHelm },
    bag: [extra],
  };
  const swapped = equipFromBag(restState, 'bag-helm');
  check('层末换装是替换而非留下空槽', swapped.equipped.helmet?.uid === 'bag-helm' && swapped.bag.length === 1);
  check('被替换的装备回到背包', swapped.bag[0].uid === 'worn-helm');
  check('地图上不能从背包换装', Boolean(equipFromBag({ ...restState, status: 'map' }, 'bag-helm').error));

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

  let fight = enterNode(createRun({ classId: 'tank', seed: 'retry-drop-seed', startedAt: 2 }), 1, 1);
  const planned = fight.dropPlan;
  fight = { ...fight, hp: 12, waveStartHp: 12 };
  fight = enterBattle(fight);
  fight = {
    ...fight,
    status: 'defeat',
    hp: 0,
    replaying: false,
    battle: fight.battle
      ? { ...fight.battle, status: 'defeat', player: { ...fight.battle.player, hp: 0 } }
      : fight.battle,
  };
  const mapAfterDeath = returnToMap(fight);
  const panelHp = playerPanel(mapAfterDeath).hp;
  check('死亡后回到地图并满血', mapAfterDeath.status === 'map' && mapAfterDeath.hp === panelHp);
  check('死亡回地图保留装备和背包', mapAfterDeath.equipped.helmet?.uid === fight.equipped.helmet?.uid);
  check('死亡回地图不保留掉落/当前波', mapAfterDeath.dropPlan === null && mapAfterDeath.pendingLoot === null && mapAfterDeath.battle === null);
  check('死亡后当前关从第 1 小结重开', mapAfterDeath.clearedWave === 0 && frontier(mapAfterDeath)?.stage === 1 && frontier(mapAfterDeath)?.wave === 1);

  saveRun(mapAfterDeath, storage);
  check('存档写入 planning.rpgGame.v1', storage.keys.length === 1 && storage.keys[0] === SAVE_KEY && hasSave(storage));
  const loaded = loadRun(storage);
  check('读档后可续关', Boolean(loaded) && loaded!.seed === mapAfterDeath.seed && loaded!.stage === 1 && loaded!.classId === 'tank');
  check('存档版本为当前规则', JSON.parse(storage.getItem(SAVE_KEY) || '{}').version === SAVE_VERSION);
  check('不会写入旧工作台 key', storage.getItem('planning.rpgModels.v1') == null);

  const legacy = memoryStorage();
  legacy.setItem(SAVE_KEY, JSON.stringify({ version: 1, seed: 'old-v1', classId: 'warrior', stage: 3, wave: 2 }));
  legacy.setItem('planning.rpgModels.v1', 'keep-workbench');
  check('旧 v1 存档不能按旧状态继续', loadRun(legacy) == null && !hasSave(legacy));
  check('丢弃旧存档时不动工作台 key', legacy.getItem('planning.rpgModels.v1') === 'keep-workbench');
  const legacyWavePick = memoryStorage();
  legacyWavePick.setItem(SAVE_KEY, JSON.stringify({ version: 2, seed: 'old-wave-pick', classId: 'warrior', stage: 1, wave: 2 }));
  legacyWavePick.setItem('planning.rpgModels.v1', 'keep-workbench');
  check('旧的按小结进图存档不能继续', loadRun(legacyWavePick) == null && !hasSave(legacyWavePick));
  check('丢弃按小结进图的存档时不动工作台 key', legacyWavePick.getItem('planning.rpgModels.v1') === 'keep-workbench');

  let dropRun = createRun({ classId: 'mage', seed: 'loot-class-seed', startedAt: 3 });
  dropRun = {
    ...dropRun,
    status: 'loot',
    wave: 1,
    replaying: false,
    pendingLoot: rollDropPlan('force-mage-drop', 4, 3, 'mage').item,
  };
  check('开局掉落职业不会给错职业', dropRun.pendingLoot?.classId === 'mage' && dropRun.pendingLoot?.tier === 4);

  const sampleLoot = makeItem('warrior', 'blue', 'armor', 1, 'sample-loot');
  const wounded = discardPendingLoot({
    ...enterNode(createRun({ classId: 'warrior', seed: 'pace', startedAt: 8 }), 1, 1),
    status: 'loot',
    hp: 17,
    replaying: false,
    clearedStage: 1,
    clearedWave: 1,
    pendingLoot: sampleLoot,
  });
  check('第 1 小结胜利后不回血', wounded.status === 'between' && wounded.hp === 17);
  const chained = continueChain(wounded);
  check('连续进入下一小结仍不回血', chained.status === 'brief' && chained.wave === 2 && chained.hp === 17 && chained.chain === true);
  const mapped = returnToMap(wounded);
  check('回到地图后满血', mapped.status === 'map' && mapped.hp === playerPanel(mapped).hp);
  const lowMap = { ...mapped, hp: 5 };
  check('地图不能直接选小结', canEnter(lowMap, 1, 2) === false && canEnter(lowMap, 1, 3) === false && canEnterStage(lowMap, 1) === true);
  check('未解锁的关不能进', canEnterStage(lowMap, 2) === false);
  const refused = enterNode(lowMap, 1, 2);
  check('从地图进入第 2 小结会被拒绝', refused.status === 'map' && refused.wave === 1 && Boolean(refused.error));
  const replay = enterStage(lowMap, 1);
  check('每次从地图进入都从第 1 小结满血开始', replay.wave === 1 && replay.chain === false && replay.hp === playerPanel(replay).hp && replay.entry === 2);
  const farmed = discardPendingLoot({
    ...replay,
    status: 'loot',
    hp: 8,
    pendingLoot: sampleLoot,
    replaying: true,
    clearedStage: 1,
    clearedWave: 3,
  });
  check('重打第 1 小结后可以继续，不强制回地图', farmed.status === 'between' && farmed.hp === 8);
  const farmWave2 = continueChain(farmed);
  check('重打已通关可以连进第 2 小结且不回血', farmWave2.status === 'brief' && farmWave2.wave === 2 && farmWave2.hp === 8 && farmWave2.chain === true);
  const farmWave3 = continueChain(discardPendingLoot({
    ...farmWave2,
    status: 'loot',
    wave: 2,
    hp: 6,
    pendingLoot: sampleLoot,
    replaying: true,
  }));
  check('重打已通关可以连进第 3 小结', farmWave3.status === 'brief' && farmWave3.wave === 3 && farmWave3.hp === 6);
  const farmEnd = discardPendingLoot({
    ...farmWave3,
    status: 'loot',
    wave: 3,
    hp: 4,
    pendingLoot: sampleLoot,
    replaying: true,
  });
  check('重打到第 3 小结仍回满并可换装', farmEnd.status === 'rest' && farmEnd.hp === playerPanel(farmEnd).hp);
  const stageEnd = discardPendingLoot({
    ...wounded,
    stage: 2,
    wave: 3,
    replaying: false,
    hp: 11,
    pendingLoot: sampleLoot,
    status: 'loot',
  });
  check('第 3 小结结束回满并进入层末换装', stageEnd.status === 'rest' && stageEnd.hp === playerPanel(stageEnd).hp);
  let dropDiffered = false;
  for (let entry = 1; entry <= 16; entry += 1) {
    const left = rollDropPlan('farm-mix', 2, 1, 'warrior', entry);
    const right = rollDropPlan('farm-mix', 2, 1, 'warrior', entry + 5);
    if (left.willDrop !== right.willDrop || left.item?.id !== right.item?.id) dropDiffered = true;
  }
  check('再次进入同一小结会重新掷掉落', dropDiffered);

  log('');
  log('## 掉落实例浮动');
  const mageBoots = calculateItemStats(getClass('mage'), 'blue', 'boots', 6);
  check(
    '目录表法师 v6 湛蓝鞋子仍是基础值',
    mageBoots.hp === 59 && mageBoots.atk === 246 && mageBoots.def === 45 && mageBoots.crit === 46 && !mageBoots.uid,
  );
  const sameBoots = sameColorSet(getClass('mage'), 'blue', 6).items.find((item) => item.slot === 'boots');
  check('同色三件套展示仍用基础值', sameBoots?.hp === 59 && sameBoots?.atk === 246 && sameBoots?.def === 45 && sameBoots?.crit === 46);

  const exampleRngValues = [0.97, 0.99, 1.04, 1.02].map((factor) => (factor - 0.95) / 0.10);
  let exampleCursor = 0;
  const exampleRolled = applyItemAffix(mageBoots, () => exampleRngValues[exampleCursor++]);
  check(
    '示例因子按生命/防御/攻击/暴击取整',
    exampleCursor === 4 && exampleRolled.hp === 57 && exampleRolled.def === 45 && exampleRolled.atk === 256 && exampleRolled.crit === 47,
    `${exampleRolled.hp}/${exampleRolled.atk}/${exampleRolled.def}/${exampleRolled.crit}`,
  );
  check('浮动不改目录原件', mageBoots.hp === 59 && mageBoots.crit === 46);

  let zeroRolls = 0;
  const zeroBase = { ...calculateItemStats(getClass('warrior'), 'red', 'helmet', 1), crit: 0 };
  const zeroRolled = applyItemAffix(zeroBase, () => {
    zeroRolls += 1;
    return 0.5;
  });
  check('暴击基础 0 保持 0 但仍消耗一次随机数', zeroRolled.crit === 0 && zeroRolls === 4);

  const wornPanel = buildPlayerStats(getClass('mage'), [exampleRolled]);
  check(
    '穿上后职业修正用浮动后的值',
    wornPanel.gear.hp === Math.max(1, Math.round(57 * 0.95))
      && wornPanel.gear.def === Math.max(1, Math.round(45 * 0.95))
      && wornPanel.gear.atk === Math.max(1, Math.round(256 * 1.2))
      && wornPanel.crit === 47,
  );

  const firstPlan = rollDropPlan('affix-seed', 4, 3, 'mage', 3);
  const secondPlan = rollDropPlan('affix-seed', 4, 3, 'mage', 3);
  check(
    '同一 seed 与同一串操作可复现浮动',
    Boolean(firstPlan.item && secondPlan.item)
      && firstPlan.item!.uid === secondPlan.item!.uid
      && firstPlan.item!.hp === secondPlan.item!.hp
      && firstPlan.item!.def === secondPlan.item!.def
      && firstPlan.item!.atk === secondPlan.item!.atk
      && firstPlan.item!.crit === secondPlan.item!.crit,
  );
  const otherEntry = rollDropPlan('affix-seed', 4, 3, 'mage', 4);
  check(
    '不同进入次数的 uid 分开',
    Boolean(firstPlan.item && otherEntry.item) && firstPlan.item!.uid !== otherEntry.item!.uid,
  );

  const streamSeed = 'stream-split';
  const streamStage = 3;
  const streamWave = 3;
  const streamEntry = 2;
  const splitPlan = rollDropPlan(streamSeed, streamStage, streamWave, 'warrior', streamEntry);
  const itemRng = createRng(streamSeed, 'drop-item', streamStage, streamWave, streamEntry);
  const splitColor = pick(itemRng, COLORS);
  const splitSlot = pick(itemRng, SLOTS);
  const splitTemplate = calculateItemStats(getClass('warrior'), splitColor, splitSlot, getStage(streamStage).dropTier);
  const splitRolled = applyItemAffix(splitTemplate, createRng(streamSeed, 'drop-affix', streamStage, streamWave, streamEntry));
  const affixHead = createRng(streamSeed, 'drop-affix', streamStage, streamWave, streamEntry)();
  const chanceHead = createRng(streamSeed, 'drop-chance', streamStage, streamWave, streamEntry)();
  const itemHead = createRng(streamSeed, 'drop-item', streamStage, streamWave, streamEntry)();
  const critHead = createRng(streamSeed, 'crit', streamStage, streamWave, streamEntry)();
  check(
    'drop-affix 与 drop-item、drop-chance、暴击流分开',
    Boolean(splitPlan.item)
      && splitPlan.item!.hp === splitRolled.hp
      && splitPlan.item!.def === splitRolled.def
      && splitPlan.item!.atk === splitRolled.atk
      && splitPlan.item!.crit === splitRolled.crit
      && new Set([affixHead, chanceHead, itemHead, critHead]).size === 4,
  );

  const keptPlan = rollDropPlan('keep-affix', 4, 3, 'warrior', 1);
  const keptItem = keptPlan.item;
  if (!keptItem) throw new Error('第 3 小结应掉落');
  const keptRun = storePendingLoot({
    ...createRun({ classId: 'warrior', seed: 'keep-affix', startedAt: 11 }),
    status: 'loot',
    wave: 3,
    replaying: false,
    pendingLoot: keptItem,
    dropPlan: keptPlan,
  });
  const storedItem = keptRun.bag.find((item) => item.uid === keptItem.uid);
  const equippedRun = equipFromBag(keptRun, keptItem.uid || '');
  const equippedItem = equippedRun.equipped[keptItem.slot];
  check(
    '换装和存包不重掷浮动',
    storedItem?.hp === keptItem.hp && storedItem?.atk === keptItem.atk && storedItem?.def === keptItem.def && storedItem?.crit === keptItem.crit
      && equippedItem?.hp === keptItem.hp && equippedItem?.atk === keptItem.atk && equippedItem?.def === keptItem.def && equippedItem?.crit === keptItem.crit,
  );

  const legacyItem = { ...mageBoots, uid: 'legacy-boots' };
  const legacyLoaded = hydrateState({
    version: SAVE_VERSION,
    seed: 'legacy-affix',
    classId: 'mage',
    className: '法师',
    startColor: null,
    stage: 1,
    wave: 1,
    hp: 29,
    equipped: { helmet: null, armor: null, boots: legacyItem },
    bag: [],
    status: 'map',
    startedAt: 1,
    finishedAt: null,
    stats: emptyStats(),
    pendingLoot: null,
    dropPlan: null,
    encounter: null,
    waveStartHp: 29,
    retryCount: 0,
    itemSeq: 1,
    defeatReason: null,
    clearedStage: 0,
    clearedWave: 0,
    replaying: false,
    chain: false,
    entry: 0,
    visits: {},
  });
  check(
    '旧实例没有浮动字段时保持原值',
    legacyLoaded?.equipped.boots?.hp === 59
      && legacyLoaded?.equipped.boots?.atk === 246
      && legacyLoaded?.equipped.boots?.def === 45
      && legacyLoaded?.equipped.boots?.crit === 46,
  );
  check('本轮没有升 SAVE_VERSION', SAVE_VERSION === 3);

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
  let smoke = createRun({ classId: 'warrior', seed: 'smoke-run', startedAt: 4 });
  const cheat = { ...makeItem('warrior', 'red', 'helmet', 6, 'cheat'), hp: 99999, def: 99999, atk: 99999, crit: 0 };
  smoke = { ...smoke, equipped: { ...smoke.equipped, helmet: cheat } };
  let steps = 0;
  let smokeOk = true;
  let reason = '';
  while (smoke.status !== 'victory' && steps < 5000) {
    steps += 1;
    if (smoke.status === 'map' || smoke.status === 'rest') {
      const node = frontier(smoke);
      if (!node) {
        smokeOk = false;
        reason = '没有下一小结';
        break;
      }
      smoke = enterStage(smoke.status === 'rest' ? continueFromRest(smoke) : smoke, node.stage);
      continue;
    }
    if (smoke.status === 'brief') {
      smoke = enterBattle(smoke);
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
    if (smoke.status === 'between') {
      smoke = continueChain(smoke);
      continue;
    }
    if (smoke.status === 'defeat') {
      smokeOk = false;
      reason = '测试角色战斗失败';
      break;
    }
  }
  check('测试角色可按 7 关 ×3 小结完整走到通关', smokeOk && smoke.status === 'victory', smokeOk ? `状态机步数 ${steps}` : reason);
  check('通关时位于第 7 关第 3 小结', smoke.stage === 7 && smoke.wave === 3 && smoke.clearedStage === 7 && smoke.clearedWave === 3);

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
