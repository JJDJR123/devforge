import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BAG_CAPACITY,
  CLASSES,
  COLOR_NAMES,
  COLORS,
  RULES,
  SLOT_NAMES,
  SLOTS,
  getClass,
  type ClassId,
  type ColorId,
  type Item,
} from '../planning/rpg/types';
import { formatCritRate } from '../planning/rpg/rules';
import { sameColorSet } from '../planning/rpg/equipment';
import { previewTimeline } from '../planning/rpg/battle';
import {
  attack,
  chooseTarget,
  clearSave,
  continueFromRest,
  createRun,
  discardBagItem,
  discardPendingLoot,
  enterBattle,
  equipFromBag,
  equipPendingLoot,
  formatDuration,
  isBagFull,
  loadRun,
  maybeSave,
  playerPanel,
  retryDefeat,
  runDurationMs,
  storePendingLoot,
  type RunState,
} from '../planning/rpg/game';
import '../styles/rpg-game.css';

type SetupScreen = 'title' | 'class' | 'color';

function hpPct(current: number, max: number): number {
  if (!max) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
}

function HpBar({ current, max }: { current: number; max: number }) {
  const shown = Math.max(0, Math.ceil(current));
  return (
    <div>
      <div className="rpg-hp-row"><span>生命</span><strong>{shown} / {max}</strong></div>
      <div className="rpg-bar" role="meter" aria-valuenow={shown} aria-valuemax={max} aria-label="生命">
        <i style={{ width: `${hpPct(current, max)}%` }} />
      </div>
    </div>
  );
}

function StatGrid({ atk, def, spd, crit }: { atk: number | string; def: number | string; spd: number | string; crit: string }) {
  return (
    <div className="rpg-stats">
      <div><div className="n">{atk}</div><div className="k">攻击</div></div>
      <div><div className="n">{def}</div><div className="k">防御</div></div>
      <div><div className="n">{spd}</div><div className="k">速度</div></div>
      <div><div className="n">{crit}</div><div className="k">暴击率</div></div>
    </div>
  );
}

function Delta({ next, prev }: { next: number; prev: number }) {
  const diff = next - prev;
  if (diff === 0) return <span className="rpg-delta">0</span>;
  const sign = diff > 0 ? '+' : '';
  return <span className={`rpg-delta ${diff > 0 ? 'up' : 'down'}`}>{sign}{diff}</span>;
}

function ItemCard({ item, extra }: { item: Item | null | undefined; extra?: string }) {
  if (!item) return <div className="rpg-item"><h3>无</h3></div>;
  return (
    <div className={`rpg-item is-${item.color}`}>
      <h3>{item.name}</h3>
      <div className="rpg-tiny">v{item.tier} · {COLOR_NAMES[item.color]} · {SLOT_NAMES[item.slot]}</div>
      <div className="rpg-stats">
        <div><div className="n">{item.hp}</div><div className="k">生命</div></div>
        <div><div className="n">{item.def}</div><div className="k">防御</div></div>
        <div><div className="n">{item.atk}</div><div className="k">攻击</div></div>
        <div><div className="n">{item.crit}</div><div className="k">暴击</div></div>
      </div>
      {extra ? <div className="rpg-tiny">{extra}</div> : null}
    </div>
  );
}

export function RpgGame() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [screen, setScreen] = useState<SetupScreen>('title');
  const [selectedClass, setSelectedClass] = useState<ClassId | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [overwriteOpen, setOverwriteOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [saveVersion, setSaveVersion] = useState(0);

  const saved = screen === 'title' && !run ? loadRun() : null;
  void saveVersion;

  function applyRun(next: RunState) {
    if (next.status !== 'battle') setAutoPlay(false);
    setNotice(next.error ?? '');
    maybeSave(next);
    setRun(next);
    setSaveVersion((value) => value + 1);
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
    setSelectedClass(null);
    setRun(null);
    setBagOpen(false);
    setAutoPlay(false);
    setNotice('');
    setScreen('class');
  }

  function startRun(color: ColorId) {
    if (!selectedClass) return;
    const querySeed = searchParams.get('seed')?.trim();
    applyRun(createRun({ classId: selectedClass, color, seed: querySeed || undefined }));
    setScreen('title');
  }

  const screenName = run?.status ?? screen;
  const canChangeGear = run?.status === 'rest' || run?.status === 'loot' || run?.status === 'map';

  return (
    <section className="rpg-game" data-rpg-screen={screenName}>
      <button type="button" className="rpg-back" onClick={() => navigate('/planning')}>返回工作台</button>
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
      {!run && screen === 'class' ? (
        <ClassScreen
          onPick={(id) => {
            setSelectedClass(id);
            setScreen('color');
          }}
          onBack={() => setScreen('title')}
        />
      ) : null}
      {!run && screen === 'color' && selectedClass ? (
        <ColorScreen
          classId={selectedClass}
          onPick={startRun}
          onBack={() => setScreen('class')}
        />
      ) : null}
      {run?.status === 'map' ? (
        <MapScreen
          run={run}
          onEnter={() => applyRun(enterBattle(run))}
          onBag={() => setBagOpen(true)}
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
      {run?.status === 'rest' ? (
        <RestScreen
          run={run}
          notice={notice}
          onContinue={() => applyRun(continueFromRest(run))}
          onBag={() => setBagOpen(true)}
        />
      ) : null}
      {run?.status === 'defeat' ? (
        <DefeatScreen run={run} onRetry={() => applyRun(retryDefeat(run))} />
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
            setSaveVersion((value) => value + 1);
          }}
        />
      ) : null}

      {bagOpen && run ? (
        <div className="rpg-overlay" onClick={() => setBagOpen(false)}>
          <div className="rpg-sheet" role="dialog" aria-label="背包" onClick={(event) => event.stopPropagation()}>
            <div className="rpg-player-head">
              <h2>背包 {run.bag.length}/{BAG_CAPACITY}</h2>
              <button type="button" className="rpg-ghost" onClick={() => setBagOpen(false)}>关闭</button>
            </div>
            <p className="rpg-tiny">装备中的三件不占背包。排序：品级从高到低，然后按部位、颜色。</p>
            <div className="rpg-bag-grid">
              {run.bag.length === 0 ? <p className="rpg-lede">背包是空的。</p> : run.bag.map((item) => (
                <div className={`rpg-bag-item is-${item.color}`} key={item.uid || item.id}>
                  <ItemCard item={item} />
                  <div className="rpg-ops">
                    <button
                      type="button"
                      disabled={!canChangeGear}
                      onClick={() => item.uid && applyRun(equipFromBag(run, item.uid))}
                    >
                      装备
                    </button>
                    <button
                      type="button"
                      className="rpg-danger"
                      onClick={() => item.uid && applyRun(discardBagItem(run, item.uid))}
                    >
                      丢弃
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {overwriteOpen ? (
        <div className="rpg-overlay" onClick={() => setOverwriteOpen(false)}>
          <div className="rpg-sheet" role="dialog" aria-label="覆盖存档" onClick={(event) => event.stopPropagation()}>
            <h2>覆盖存档？</h2>
            <p className="rpg-lede">开始新的一局会覆盖当前进度。</p>
            <div className="rpg-actions two">
              <button type="button" className="rpg-danger" onClick={() => { clearSave(); beginNewRun(); }}>覆盖并开始</button>
              <button type="button" className="rpg-ghost" onClick={() => setOverwriteOpen(false)}>取消</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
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
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>回合制小游戏</h1>
        <p className="rpg-lede">选择职业，收集装备，打通七关。</p>
      </header>
      <div className="rpg-card rpg-stack">
        {saved ? (
          <p className="rpg-lede">已有存档：{saved.className} · 第 {saved.stage} 关第 {saved.wave} 小结</p>
        ) : (
          <p className="rpg-lede">一局七关，每关三个小结。胜利后可获得装备，休息时换装并恢复部分生命。</p>
        )}
        <div className="rpg-actions">
          {saved ? <button type="button" className="rpg-primary" onClick={onContinue}>继续</button> : null}
          <button type="button" className={saved ? '' : 'rpg-primary'} onClick={onNew}>新的一局</button>
        </div>
      </div>
    </>
  );
}

function ClassScreen({ onPick, onBack }: { onPick: (id: ClassId) => void; onBack: () => void }) {
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>选择职业</h1>
      </header>
      <div className="rpg-stack">
        {CLASSES.map((cls) => (
          <button type="button" className="rpg-choice" key={cls.id} onClick={() => onPick(cls.id)}>
            <b>{cls.name}</b>
            <span>速度 {cls.spd} · {cls.blurb}</span>
          </button>
        ))}
      </div>
      <button type="button" className="rpg-ghost" onClick={onBack}>返回</button>
    </>
  );
}

function ColorScreen({
  classId,
  onPick,
  onBack,
}: {
  classId: ClassId;
  onPick: (color: ColorId) => void;
  onBack: () => void;
}) {
  const character = getClass(classId);
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>选择初始套装颜色</h1>
        <p className="rpg-lede">职业：{character.name}。获得该颜色的 v1 三件套，背包为空。</p>
      </header>
      <div className="rpg-stack">
        {COLORS.map((color) => {
          const set = sameColorSet(character, color, 1);
          const panel = set.player;
          return (
            <button type="button" className={`rpg-choice is-${color}`} key={color} onClick={() => onPick(color)}>
              <b>{COLOR_NAMES[color]}套装</b>
              <span>生命 {panel.hp} · 防御 {panel.def} · 攻击 {panel.atk} · 暴击 {panel.crit}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="rpg-ghost" onClick={onBack}>返回</button>
    </>
  );
}

function MapScreen({ run, onEnter, onBag }: { run: RunState; onEnter: () => void; onBag: () => void }) {
  const panel = playerPanel(run);
  const encounter = run.encounter;
  const finalBattle = Boolean(encounter?.finalBattle);
  const title = finalBattle ? '最终战' : `第 ${run.stage} 关 · 第 ${run.wave} 小结`;
  const names = encounter ? encounter.monsters.map((mon) => mon.displayName).join('、') : '';
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>{title}</h1>
        {names ? <p className="rpg-lede">{names}</p> : null}
      </header>
      <div className="rpg-card">
        <HpBar current={run.hp} max={panel.hp} />
        <StatGrid atk={panel.atk} def={panel.def} spd={panel.spd} crit={formatCritRate(panel.crit)} />
      </div>
      <div className="rpg-card rpg-map">
        {[1, 2, 3, 4, 5, 6, 7].map((stage) => (
          <div className="rpg-stage" key={stage}>
            <div className="rpg-stage-label">第 {stage} 关</div>
            <div className="rpg-nodes">
              {[1, 2, 3].map((wave) => {
                const past = stage < run.stage || (stage === run.stage && wave < run.wave);
                const current = stage === run.stage && wave === run.wave;
                const finalNode = stage === 7 && wave === 3;
                const cls = [
                  'rpg-node',
                  past ? 'is-done' : '',
                  current ? 'is-current' : '',
                  !past && !current ? 'is-locked' : '',
                  finalNode ? 'is-final' : '',
                ].filter(Boolean).join(' ');
                return <div className={cls} key={wave}>{finalNode ? '最终战' : `小结 ${wave}`}</div>;
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="rpg-actions">
        <button type="button" className="rpg-primary" onClick={onEnter}>{finalBattle ? '进入最终战' : '进入战斗'}</button>
        <button type="button" className="rpg-ghost" onClick={onBag}>背包 {run.bag.length}/{BAG_CAPACITY}</button>
      </div>
    </>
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
  const encounter = run.encounter;
  const title = encounter?.finalBattle ? '最终战' : `第 ${run.stage} 关 · 第 ${run.wave} 小结`;
  const preview = previewTimeline(battle, 6);
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>{title}</h1>
        {encounter?.finalBattle ? <p className="rpg-lede">第 7 关第 3 小结</p> : null}
      </header>
      <div className="rpg-card">
        <div className="rpg-player-head">
          <b>你 · {run.className}</b>
          <span className="rpg-tiny">行动 {battle.actionCount} / {RULES.actionLimit}</span>
        </div>
        <HpBar current={battle.player.hp} max={battle.player.maxHp} />
        <StatGrid
          atk={battle.player.atk}
          def={battle.player.def}
          spd={battle.player.spd}
          crit={formatCritRate(battle.player.crit)}
        />
      </div>
      <div className="rpg-monsters">
        {battle.monsters.map((mon) => {
          const dead = mon.hpLeft <= 0;
          const selected = !dead && mon.index === battle.targetIndex;
          return (
            <button
              type="button"
              key={mon.index}
              className={`rpg-monster${selected ? ' is-selected' : ''}${dead ? ' is-dead' : ''}`}
              disabled={dead}
              aria-pressed={selected}
              onClick={() => onTarget(mon.index)}
            >
              <span className="rpg-monster-head">
                <b>{mon.displayName || mon.name}</b>
                {mon.finalBoss ? <span className="rpg-tag">最终战</span> : mon.elite ? <span className="rpg-tag">精英</span> : null}
              </span>
              <HpBar current={mon.hpLeft} max={mon.hp} />
              <div className="rpg-stats">
                <div><div className="n">{mon.atk}</div><div className="k">攻击</div></div>
                <div><div className="n">{mon.def}</div><div className="k">防御</div></div>
                <div><div className="n">{mon.spd}</div><div className="k">速度</div></div>
                <div><div className="n">—</div><div className="k">暴击</div></div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="rpg-sticky">
        <div className="rpg-toggle">
          <span>自动播放</span>
          <button type="button" onClick={onToggleAuto}>{autoPlay ? '关闭' : '开启'}</button>
        </div>
        <button type="button" className="rpg-primary" disabled={battle.status !== 'active'} onClick={onAttack}>攻击</button>
      </div>
      <div className="rpg-card">
        <h3>行动顺序</h3>
        <div className="rpg-timeline">
          {preview.length === 0
            ? <span className="rpg-tiny">战斗已结束</span>
            : preview.map((item) => (
              <div className={`rpg-chip${item.isPlayer ? ' is-you' : ''}`} key={item.key}>{item.name}</div>
            ))}
        </div>
      </div>
      <div className="rpg-card">
        <h3>战斗日志</h3>
        <div className="rpg-log" ref={logRef} aria-live="polite">
          {battle.log.length === 0
            ? <div className="is-system">等待出手。</div>
            : battle.log.slice(-24).map((line, index) => (
              <div key={`${line.text}-${index}`} className={`${line.crit ? 'is-crit' : ''} ${line.type === 'system' ? 'is-system' : ''}`}>
                {line.text}
              </div>
            ))}
        </div>
      </div>
    </>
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
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>战利品</h1>
        <p className="rpg-lede">第 {run.stage} 关第 {run.wave} 小结胜利</p>
      </header>
      <div className="rpg-card rpg-stack">
        {loot && current ? (
          <div className="rpg-compare">
            <ItemCard item={current} extra={`当前${SLOT_NAMES[current.slot]}`} />
            <div className="rpg-diff">
              生命 <Delta next={loot.hp} prev={current.hp} /><br />
              防御 <Delta next={loot.def} prev={current.def} /><br />
              攻击 <Delta next={loot.atk} prev={current.atk} /><br />
              暴击 <Delta next={loot.crit} prev={current.crit} />
            </div>
            <ItemCard item={loot} extra="新掉落" />
          </div>
        ) : null}
        {full ? (
          <p className="rpg-warn">背包已满（10/10）。要装备或存包，请先丢弃一件背包物品。不能静默销毁正在穿的装备。</p>
        ) : (
          <p className="rpg-tiny">背包 {run.bag.length}/{BAG_CAPACITY}</p>
        )}
        {notice ? <p className="rpg-warn">{notice}</p> : null}
        <div className="rpg-actions three">
          <button type="button" className="rpg-primary" disabled={full} onClick={onEquip}>装备</button>
          <button type="button" disabled={full} onClick={onStore}>存包</button>
          <button type="button" className="rpg-danger" onClick={onDiscard}>丢弃</button>
        </div>
        <button type="button" className="rpg-ghost" onClick={onBag}>背包 {run.bag.length}/{BAG_CAPACITY}</button>
      </div>
    </>
  );
}

function RestScreen({
  run,
  notice,
  onContinue,
  onBag,
}: {
  run: RunState;
  notice: string;
  onContinue: () => void;
  onBag: () => void;
}) {
  const panel = playerPanel(run);
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>休息</h1>
        <p className="rpg-lede">恢复 30% 最大生命，可免费换装。</p>
      </header>
      <div className="rpg-card rpg-stack">
        <HpBar current={run.hp} max={panel.hp} />
        <StatGrid atk={panel.atk} def={panel.def} spd={panel.spd} crit={formatCritRate(panel.crit)} />
        <p className="rpg-tiny">回血只结算一次。换装后若最大生命下降，当前生命会随之调整。</p>
        {notice ? <p className="rpg-warn">{notice}</p> : null}
        <div className="rpg-actions">
          <button type="button" className="rpg-primary" onClick={onContinue}>继续前进</button>
          <button type="button" className="rpg-ghost" onClick={onBag}>背包 {run.bag.length}/{BAG_CAPACITY}</button>
        </div>
      </div>
      <div className="rpg-card">
        <h3>当前装备</h3>
        <div className="rpg-slots">
          {SLOTS.map((slot) => <ItemCard key={slot} item={run.equipped[slot]} />)}
        </div>
      </div>
    </>
  );
}

function DefeatScreen({ run, onRetry }: { run: RunState; onRetry: () => void }) {
  const reason = run.battle?.reason ?? run.defeatReason;
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>战斗失败</h1>
        <p className="rpg-lede">可以重试当前小结：恢复满血，保留装备和背包，不重新掷掉落。</p>
      </header>
      <div className="rpg-card rpg-stack">
        <p className="rpg-lede">{reason === 'timeout' ? '本场行动次数已达上限。' : '生命已经耗尽。'}</p>
        <button type="button" className="rpg-primary" onClick={onRetry}>重试当前小结</button>
      </div>
    </>
  );
}

function VictoryScreen({ run, onRestart }: { run: RunState; onRestart: () => void }) {
  return (
    <>
      <header className="rpg-brand">
        <div className="rpg-kicker">回合制小游戏</div>
        <h1>通关</h1>
        <p className="rpg-lede">七关全部完成。</p>
      </header>
      <div className="rpg-card rpg-stack">
        <div className="rpg-stat-list">
          <div><span>用时</span><strong>{formatDuration(runDurationMs(run))}</strong></div>
          <div><span>总行动数</span><strong>{run.stats.actions}</strong></div>
          <div><span>总伤害</span><strong>{run.stats.damage}</strong></div>
          <div><span>暴击次数</span><strong>{run.stats.crits}</strong></div>
          <div><span>掉落件数</span><strong>{run.stats.drops}</strong></div>
        </div>
        <button type="button" className="rpg-primary" onClick={onRestart}>重新开始</button>
      </div>
    </>
  );
}
