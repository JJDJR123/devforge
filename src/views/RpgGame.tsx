import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BAG_CAPACITY,
  CLASSES,
  COLOR_NAMES,
  RULES,
  SAVE_KEY,
  SLOT_NAMES,
  SLOTS,
  type ClassId,
  type Item,
} from '../planning/rpg/types';
import { formatCritRate } from '../planning/rpg/rules';
import { previewTimeline } from '../planning/rpg/battle';
import {
  attack,
  canEnter,
  chooseTarget,
  clearSave,
  continueChain,
  continueFromRest,
  createRun,
  discardBagItem,
  discardPendingLoot,
  enterBattle,
  enterNode,
  equipFromBag,
  equipPendingLoot,
  formatDuration,
  frontier,
  isBagFull,
  isCleared,
  loadRun,
  maybeSave,
  playerPanel,
  retryDefeat,
  returnToMap,
  runDurationMs,
  storePendingLoot,
  type RunState,
} from '../planning/rpg/game';
import '../styles/rpg-game.css';

type SetupScreen = 'title' | 'class';

function lifeLine(current: number, max: number): string {
  const shown = Math.max(0, Math.round(current));
  const cells = 12;
  const filled = max > 0 ? Math.max(0, Math.min(cells, Math.round((shown / max) * cells))) : 0;
  return `生命 ${shown}/${max}  [${'='.repeat(filled)}${'-'.repeat(cells - filled)}]`;
}

function rule(title: string) {
  return `-------- ${title} --------`;
}

function colorClass(color: string | undefined): string {
  if (color === 'red') return 'rpg-red';
  if (color === 'blue') return 'rpg-blue';
  if (color === 'green') return 'rpg-green';
  return '';
}

function itemLine(item: Item | null | undefined): string {
  if (!item) return '无';
  return `${item.name}  生命 ${item.hp}  攻击 ${item.atk}  防御 ${item.def}  暴击 ${item.crit}`;
}

function Cmd({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}>
      [{label}]
    </button>
  );
}

export function RpgGame() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [screen, setScreen] = useState<SetupScreen>('title');
  const [run, setRun] = useState<RunState | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [overwriteOpen, setOverwriteOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [discarded] = useState(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { raw = null; }
    const loaded = loadRun();
    return Boolean(raw && !loaded);
  });

  const saved = screen === 'title' && !run ? loadRun() : null;

  function applyRun(next: RunState) {
    if (next.status !== 'battle') setAutoPlay(false);
    setNotice(next.error ?? '');
    maybeSave(next);
    setRun(next);
  }

  useEffect(() => {
    if (!autoPlay) return undefined;
    if (!run || run.status !== 'battle' || run.battle?.status !== 'active') {
      setAutoPlay(false);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      const next = attack(run);
      if (next === run) {
        setAutoPlay(false);
        return;
      }
      if (next.status !== 'battle') setAutoPlay(false);
      setNotice(next.error ?? '');
      maybeSave(next);
      setRun(next);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [autoPlay, run]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setBagOpen(false);
      setOverwriteOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function beginNewRun() {
    setOverwriteOpen(false);
    setRun(null);
    setBagOpen(false);
    setAutoPlay(false);
    setNotice('');
    setScreen('class');
  }

  function startRun(classId: ClassId) {
    const querySeed = searchParams.get('seed')?.trim();
    applyRun(createRun({ classId, seed: querySeed || undefined }));
    setScreen('title');
  }

  const screenName = run?.status ?? screen;
  const canWearFromBag = run?.status === 'rest';

  return (
    <section className="rpg-game" data-rpg-screen={screenName}>
      <button type="button" className="rpg-back" onClick={() => navigate('/planning')}>[返回工作台]</button>
      {discarded && !run ? <p className="rpg-line">旧进度与当前规则不兼容，已丢弃。</p> : null}
      {!run && screen === 'title' ? (
        <TitleScreen
          saved={saved}
          onContinue={() => {
            const loaded = loadRun();
            if (!loaded) return;
            setAutoPlay(false);
            setNotice('');
            setRun(loaded);
          }}
          onNew={() => {
            if (loadRun()) setOverwriteOpen(true);
            else beginNewRun();
          }}
        />
      ) : null}
      {!run && screen === 'class' ? <ClassScreen onPick={startRun} onBack={() => setScreen('title')} /> : null}
      {run?.status === 'map' ? (
        <MapScreen
          run={run}
          onEnter={(stage, wave) => applyRun(enterNode(run, stage, wave))}
          onBag={() => setBagOpen(true)}
        />
      ) : null}
      {run?.status === 'brief' ? (
        <BriefScreen
          run={run}
          onFight={() => applyRun(enterBattle(run))}
          onMap={() => applyRun(returnToMap(run))}
        />
      ) : null}
      {run?.status === 'battle' && run.battle ? (
        <BattleScreen
          run={run}
          autoPlay={autoPlay}
          onTarget={(index) => applyRun(chooseTarget(run, index))}
          onAttack={() => applyRun(attack(run))}
          onToggleAuto={() => setAutoPlay((value) => !value)}
        />
      ) : null}
      {run?.status === 'loot' ? (
        <LootScreen
          run={run}
          notice={notice}
          onEquip={() => applyRun(equipPendingLoot(run))}
          onStore={() => applyRun(storePendingLoot(run))}
          onDiscard={() => applyRun(discardPendingLoot(run))}
          onBag={() => setBagOpen(true)}
        />
      ) : null}
      {run?.status === 'between' ? (
        <BetweenScreen
          run={run}
          onNext={() => applyRun(continueChain(run))}
          onMap={() => applyRun(returnToMap(run))}
        />
      ) : null}
      {run?.status === 'rest' ? (
        <RestScreen
          run={run}
          notice={notice}
          onNext={() => {
            const next = frontier(run);
            if (!next) return;
            applyRun(enterNode(run, next.stage, next.wave));
          }}
          onMap={() => applyRun(continueFromRest(run))}
          onBag={() => setBagOpen(true)}
        />
      ) : null}
      {run?.status === 'defeat' ? (
        <DefeatScreen
          run={run}
          onRetry={() => applyRun(enterBattle(retryDefeat(run)))}
          onMap={run.replaying ? () => applyRun(returnToMap(run)) : undefined}
        />
      ) : null}
      {run?.status === 'victory' ? (
        <VictoryScreen
          run={run}
          onRestart={() => {
            clearSave();
            setRun(null);
            setScreen('title');
            setBagOpen(false);
            setAutoPlay(false);
            setNotice('');
          }}
        />
      ) : null}

      {bagOpen && run ? (
        <div className="rpg-note">
          <div className="rpg-note-inner">
            <p className="rpg-rule">{rule(`背包 ${run.bag.length}/${BAG_CAPACITY}`)}</p>
            <p className="rpg-line rpg-muted">身上的装备不占背包。排序：品级、部位、颜色。</p>
            <p className="rpg-line">身上</p>
            {SLOTS.map((slot) => (
              <p className="rpg-line" key={slot}>
                {SLOT_NAMES[slot]}{' '}
                <span className={colorClass(run.equipped[slot]?.color)}>{itemLine(run.equipped[slot])}</span>
              </p>
            ))}
            <p className="rpg-rule">--------</p>
            {run.bag.length === 0 ? <p className="rpg-line">背包是空的。</p> : run.bag.map((item) => (
              <div key={item.uid || item.id}>
                <p className={`rpg-line ${colorClass(item.color)}`}>{itemLine(item)}</p>
                <div className="rpg-actions">
                  {canWearFromBag ? (
                    <Cmd label="装备" onClick={() => item.uid && applyRun(equipFromBag(run, item.uid))} />
                  ) : null}
                  <Cmd label="丢弃" onClick={() => item.uid && applyRun(discardBagItem(run, item.uid))} />
                </div>
              </div>
            ))}
            {notice ? <p className="rpg-line">{notice}</p> : null}
            <div className="rpg-actions">
              <Cmd label="关闭" onClick={() => setBagOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      {overwriteOpen ? (
        <div className="rpg-note">
          <div className="rpg-note-inner">
            <p className="rpg-rule">{rule('覆盖存档')}</p>
            <p className="rpg-line">开始新的一局会覆盖当前进度。</p>
            <div className="rpg-actions">
              <Cmd label="覆盖并开始" onClick={() => { clearSave(); beginNewRun(); }} />
              <Cmd label="取消" onClick={() => setOverwriteOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function progressText(state: RunState): string {
  if (state.clearedStage <= 0) return '尚未通过小结';
  if (state.clearedStage >= 7 && state.clearedWave >= 3) return '已通关';
  return `已通过第 ${state.clearedStage} 关第 ${state.clearedWave} 小结`;
}

function TitleScreen({
  saved,
  onContinue,
  onNew,
}: {
  saved: RunState | null;
  onContinue: () => void;
  onNew: () => void;
}) {
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('回合制小游戏')}</p>
      <h1>回合制小游戏</h1>
      <p className="rpg-line">选择职业，收集装备，打通七关。</p>
      <p className="rpg-line">
        {saved ? `已有存档：${saved.className} · ${progressText(saved)}` : '一局七关，每关三个小结。开局没有装备。'}
      </p>
      <div className="rpg-actions">
        {saved ? <Cmd label="继续" onClick={onContinue} /> : null}
        <Cmd label="新的一局" onClick={onNew} />
      </div>
    </div>
  );
}

function ClassScreen({ onPick, onBack }: { onPick: (id: ClassId) => void; onBack: () => void }) {
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('选择职业')}</p>
      <h1>选择职业</h1>
      {CLASSES.map((cls) => (
        <p className="rpg-line" key={cls.id}>
          <Cmd label={cls.name} onClick={() => onPick(cls.id)} />
          <span className="rpg-muted">速度 {cls.spd} · {cls.blurb}</span>
        </p>
      ))}
      <div className="rpg-actions">
        <Cmd label="返回" onClick={onBack} />
      </div>
    </div>
  );
}

function StatLine({ atk, def, spd, crit }: { atk: number; def: number; spd: number; crit: string }) {
  return <p className="rpg-line">攻击 {atk}  防御 {def}  速度 {spd}  暴击 {crit}</p>;
}

function MapScreen({
  run,
  onEnter,
  onBag,
}: {
  run: RunState;
  onEnter: (stage: number, wave: number) => void;
  onBag: () => void;
}) {
  const panel = playerPanel(run);
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('关卡地图')}</p>
      <h1>{run.className}</h1>
      <p className="rpg-line">{progressText(run)}</p>
      <p className="rpg-line">{lifeLine(run.hp, panel.hp)}</p>
      <StatLine atk={panel.atk} def={panel.def} spd={panel.spd} crit={formatCritRate(panel.crit)} />
      <p className="rpg-line">身上 {SLOTS.map((slot) => `${SLOT_NAMES[slot]}:${run.equipped[slot]?.name ?? '无'}`).join('  ')}</p>
      {[1, 2, 3, 4, 5, 6, 7].map((stage) => (
        <div className="rpg-map-row" key={stage}>
          <span>第 {stage} 关</span>
          {[1, 2, 3].map((wave) => {
            const open = canEnter(run, stage, wave);
            const cleared = isCleared(run, stage, wave);
            const current = frontier(run)?.stage === stage && frontier(run)?.wave === wave;
            const label = stage === 7 && wave === 3 ? '最终战' : `小结 ${wave}`;
            const mark = cleared ? '已通过' : current ? '当前' : '未开放';
            return open ? (
              <Cmd key={wave} label={`${label} ${mark}`} onClick={() => onEnter(stage, wave)} />
            ) : (
              <span key={wave} className="rpg-muted"> {label} {mark}</span>
            );
          })}
        </div>
      ))}
      <div className="rpg-actions">
        <Cmd label={`背包 ${run.bag.length}/${BAG_CAPACITY}`} onClick={onBag} />
      </div>
    </div>
  );
}

function BriefScreen({ run, onFight, onMap }: { run: RunState; onFight: () => void; onMap: () => void }) {
  const panel = playerPanel(run);
  const title = run.encounter?.finalBattle ? '最终战' : `第 ${run.stage} 关 · 小结 ${run.wave}`;
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule(title)}</p>
      <h1>{title}</h1>
      <p className="rpg-line">{run.chain ? '沿用当前生命，这一小结没有回复。' : '从地图进入，满血开战。'}</p>
      <p className="rpg-line">{lifeLine(run.hp, panel.hp)}</p>
      <StatLine atk={panel.atk} def={panel.def} spd={panel.spd} crit={formatCritRate(panel.crit)} />
      {(run.encounter?.monsters ?? []).map((mon) => (
        <p className="rpg-line" key={mon.index}>
          {mon.displayName}  生命 {mon.hp}  攻击 {mon.atk}  防御 {mon.def}  速度 {mon.spd}
          {mon.finalBoss ? '  最终战' : mon.elite ? '  精英' : ''}
        </p>
      ))}
      <div className="rpg-actions">
        <Cmd label={run.encounter?.finalBattle ? '进入最终战' : '进入战斗'} onClick={onFight} />
        <Cmd label="返回地图" onClick={onMap} />
      </div>
    </div>
  );
}

function BattleScreen({
  run,
  autoPlay,
  onTarget,
  onAttack,
  onToggleAuto,
}: {
  run: RunState;
  autoPlay: boolean;
  onTarget: (index: number) => void;
  onAttack: () => void;
  onToggleAuto: () => void;
}) {
  const battle = run.battle;
  const logRef = useLogScroll(battle?.log.length ?? 0);
  if (!battle) return null;
  const title = run.encounter?.finalBattle ? '最终战' : `第 ${run.stage} 关 · 小结 ${run.wave}`;
  const preview = previewTimeline(battle, 6);
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule(title)}</p>
      <h1>{title}</h1>
      <p className="rpg-line">你 · {run.className}    行动 {battle.actionCount}/{RULES.actionLimit}</p>
      <p className="rpg-line">{lifeLine(battle.player.hp, battle.player.maxHp)}</p>
      <StatLine atk={battle.player.atk} def={battle.player.def} spd={battle.player.spd} crit={formatCritRate(battle.player.crit)} />
      <p className="rpg-rule">-------- 敌人 --------</p>
      {battle.monsters.map((mon) => {
        const dead = mon.hpLeft <= 0;
        const selected = !dead && mon.index === battle.targetIndex;
        return (
          <button
            type="button"
            key={mon.index}
            className={`rpg-target${dead ? ' rpg-dead' : ''}`}
            disabled={dead}
            onClick={() => onTarget(mon.index)}
          >
            {selected ? '> ' : '  '}
            {mon.displayName || mon.name}
            {mon.finalBoss ? ' 最终战' : mon.elite ? ' 精英' : ''}
            {'  '}
            {lifeLine(mon.hpLeft, mon.hp)}
            {`  攻击 ${mon.atk}  防御 ${mon.def}  速度 ${mon.spd}  暴击 —`}
            {dead ? '  倒下' : ''}
          </button>
        );
      })}
      <p className="rpg-rule">-------- 行动顺序 --------</p>
      <p className="rpg-line">
        {preview.length === 0 ? '战斗已结束' : preview.map((item, index) => `${index + 1}.${item.name}`).join('  ')}
      </p>
      <p className="rpg-rule">-------- 战斗日志 --------</p>
      <div className="rpg-log" ref={logRef} aria-live="polite">
        {battle.log.length === 0 ? <p className="rpg-line rpg-muted">等待出手。</p> : battle.log.slice(-24).map((line, index) => (
          <p key={`${line.text}-${index}`} className={`rpg-line${line.crit ? ' rpg-crit' : ''}${line.type === 'system' ? ' rpg-muted' : ''}`}>
            {line.text}
          </p>
        ))}
      </div>
      <div className="rpg-actions">
        <Cmd label={autoPlay ? '停止' : '自动'} onClick={onToggleAuto} />
        <Cmd label="攻击" disabled={battle.status !== 'active'} onClick={onAttack} />
      </div>
    </div>
  );
}

function useLogScroll(length: number) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (node) node.scrollTop = node.scrollHeight;
  }, [node, length]);
  return setNode;
}

function LootScreen({
  run,
  notice,
  onEquip,
  onStore,
  onDiscard,
  onBag,
}: {
  run: RunState;
  notice: string;
  onEquip: () => void;
  onStore: () => void;
  onDiscard: () => void;
  onBag: () => void;
}) {
  const loot = run.pendingLoot;
  const current = loot ? run.equipped[loot.slot] : null;
  const full = isBagFull(run);
  const displace = Boolean(current);
  const equipBlocked = full && displace;
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('战利品')}</p>
      <h1>战利品</h1>
      <p className="rpg-line">第 {run.stage} 关第 {run.wave} 小结胜利</p>
      {loot ? (
        <>
          <p className="rpg-line">当前{SLOT_NAMES[loot.slot]}</p>
          <p className={`rpg-line ${colorClass(current?.color)}`}>{itemLine(current)}</p>
          <p className="rpg-line">新掉落</p>
          <p className={`rpg-line ${colorClass(loot.color)}`}>{itemLine(loot)}</p>
          {current ? (
            <p className="rpg-line">
              差值  生命 {signed(loot.hp - current.hp)}  攻击 {signed(loot.atk - current.atk)}  防御 {signed(loot.def - current.def)}  暴击 {signed(loot.crit - current.crit)}
            </p>
          ) : <p className="rpg-line">这个部位现在是空的。</p>}
        </>
      ) : null}
      <p className="rpg-line">背包 {run.bag.length}/{BAG_CAPACITY}</p>
      {equipBlocked ? <p className="rpg-line">背包已满（10/10）。要替换身上的装备或存包，请先丢弃一件背包物品。</p> : null}
      {notice ? <p className="rpg-line">{notice}</p> : null}
      <div className="rpg-actions">
        <Cmd label="装备" disabled={equipBlocked} onClick={onEquip} />
        <Cmd label="存包" disabled={full} onClick={onStore} />
        <Cmd label="丢弃" onClick={onDiscard} />
        <Cmd label={`背包 ${run.bag.length}/${BAG_CAPACITY}`} onClick={onBag} />
      </div>
    </div>
  );
}

function signed(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

function BetweenScreen({ run, onNext, onMap }: { run: RunState; onNext: () => void; onMap: () => void }) {
  const panel = playerPanel(run);
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('小结结束')}</p>
      <h1>小结结束</h1>
      <p className="rpg-line">前两小结不回复生命。可以继续下一小结，或回到地图。</p>
      <p className="rpg-line">{lifeLine(run.hp, panel.hp)}</p>
      <div className="rpg-actions">
        <Cmd label="继续下一小结" onClick={onNext} />
        <Cmd label="返回地图" onClick={onMap} />
      </div>
    </div>
  );
}

function RestScreen({
  run,
  notice,
  onNext,
  onMap,
  onBag,
}: {
  run: RunState;
  notice: string;
  onNext: () => void;
  onMap: () => void;
  onBag: () => void;
}) {
  const panel = playerPanel(run);
  const next = frontier(run);
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('本关结束')}</p>
      <h1>本关结束</h1>
      <p className="rpg-line">生命已回满。现在可以换装，然后进入下一关。</p>
      <p className="rpg-line">{lifeLine(run.hp, panel.hp)}</p>
      <StatLine atk={panel.atk} def={panel.def} spd={panel.spd} crit={formatCritRate(panel.crit)} />
      {SLOTS.map((slot) => (
        <p className="rpg-line" key={slot}>
          {SLOT_NAMES[slot]} <span className={colorClass(run.equipped[slot]?.color)}>{itemLine(run.equipped[slot])}</span>
        </p>
      ))}
      {notice ? <p className="rpg-line">{notice}</p> : null}
      <div className="rpg-actions">
        {next ? <Cmd label="进入下一关" onClick={onNext} /> : null}
        <Cmd label="返回地图" onClick={onMap} />
        <Cmd label={`背包 ${run.bag.length}/${BAG_CAPACITY}`} onClick={onBag} />
      </div>
    </div>
  );
}

function DefeatScreen({
  run,
  onRetry,
  onMap,
}: {
  run: RunState;
  onRetry: () => void;
  onMap?: () => void;
}) {
  const reason = run.battle?.reason ?? run.defeatReason;
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('战斗失败')}</p>
      <h1>战斗失败</h1>
      <p className="rpg-line">
        {reason === 'timeout' ? '行动次数达到上限。' : '生命已经耗尽。'}
        重试会满血再战，保留装备和背包，不重新掉落。
      </p>
      <div className="rpg-actions">
        <Cmd label="重试" onClick={onRetry} />
        {onMap ? <Cmd label="返回地图" onClick={onMap} /> : null}
      </div>
    </div>
  );
}

function VictoryScreen({ run, onRestart }: { run: RunState; onRestart: () => void }) {
  return (
    <div className="rpg-block">
      <p className="rpg-rule">{rule('通关')}</p>
      <h1>通关</h1>
      <p className="rpg-line">七关全部完成。</p>
      <p className="rpg-line">用时        {formatDuration(runDurationMs(run))}</p>
      <p className="rpg-line">总行动数    {run.stats.actions}</p>
      <p className="rpg-line">总伤害      {run.stats.damage}</p>
      <p className="rpg-line">暴击次数    {run.stats.crits}</p>
      <p className="rpg-line">掉落件数    {run.stats.drops}</p>
      <div className="rpg-actions">
        <Cmd label="重新开始" onClick={onRestart} />
      </div>
    </div>
  );
}
