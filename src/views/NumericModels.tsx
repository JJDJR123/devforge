import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  FileText,
  ChevronRight,
  FlaskConical,
  Link2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Table2,
} from 'lucide-react';
import {
  COLOR_CODES,
  COLOR_NAMES,
  SLOT_CODES,
  SLOT_NAMES,
  advanceBattle,
  calculateItemStats,
  buildPlayerStats,
  budgetForTier,
  classBaseStats,
  createBattle,
  createRpgModelId,
  createSeedModel,
  generateMonster,
  forecastBattle,
  loadModels,
  parseEquipmentId,
  playerStats,
  runGuaranteeTest,
  saveModels,
  type BattleState,
  type ClassCorrection,
  type ItemStats,
  type RpgClassId,
  type RpgColor,
  type RpgEquipment,
  type RpgModel,
  type RpgSlot,
  type RpgStat,
} from '../planning/rpgModel';
import '../styles/numeric-models.css';

const ANCHOR_DOC = `/docs/${encodeURIComponent('数值理论-锚点.md')}`;
const SLOTS: RpgSlot[] = ['helmet', 'armor', 'boots'];

function defaultIds(model: RpgModel, classId: RpgClassId): Record<RpgSlot, string> {
  return {
    helmet: `10-01-01-01-${model.classes.find((item) => item.id === classId)?.code || '01'}`,
    armor: `10-01-01-02-${model.classes.find((item) => item.id === classId)?.code || '01'}`,
    boots: `10-01-01-03-${model.classes.find((item) => item.id === classId)?.code || '01'}`,
  };
}

export function NumericModels() {
  const navigate = useNavigate();
  const { modelId } = useParams();
  const requestedId = modelId ? decodeURIComponent(modelId) : '';
  const [models, setModels] = useState<RpgModel[]>(() => loadModels());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const selected = requestedId
    ? models.find((model) => model.id === requestedId) || (requestedId === 'rpg-text' ? models[0] : null)
    : null;

  useEffect(() => {
    saveModels(models);
  }, [models]);

  function openModel(id: string) {
    navigate(`/planning/models/${encodeURIComponent(id)}`);
  }

  function updateModel(next: RpgModel) {
    setModels((current) => current.map((model) => model.id === next.id ? next : model));
  }

  function createModel() {
    const model = createSeedModel(newName.trim() || `RPG 模型 ${models.length + 1}`, createRpgModelId());
    setModels((current) => [...current, model]);
    setNewName('');
    setCreating(false);
    openModel(model.id);
  }

  if (selected) {
    return <RpgModelDetail model={selected} onBack={() => navigate('/planning/models')} onChange={updateModel} />;
  }

  if (requestedId) {
    return (
      <section className="rpg-models">
        <div className="page-missing">
          <div className="page-missing-icon"><FlaskConical size={26} /></div>
          <h1>这个模型不存在</h1>
          <p>链接里的模型可能还没有在当前浏览器创建，或者已经被删除。</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/planning/models')}>返回模型列表</button>
        </div>
      </section>
    );
  }

  return (
    <section className="rpg-models">
      <header className="rpg-models-head">
        <button type="button" className="rpg-back" onClick={() => navigate('/planning')}><ArrowLeft size={13} /> 策划工作台</button>
        <div>
          <span className="eyebrow"><Calculator size={12} /> NUMERIC MODELS / 数值模型</span>
          <h1>选择一个模型，<em>开始试算。</em></h1>
          <p>小模型不依赖 Excel。每个模型有自己的一套职业、怪物、装备和规则；Excel 只作为后续导入导出。</p>
        </div>
        <div className="rpg-model-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={14} /> 新建 RPG 模型</button>
          <a className="btn btn-ghost" href={ANCHOR_DOC} target="_blank" rel="noreferrer"><FileText size={14} /> 锚定理论</a>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/planning/numeric')}><Table2 size={14} /> Excel 实验台</button>
        </div>
      </header>

      {creating ? (
        <div className="rpg-create-row">
          <input autoFocus value={newName} maxLength={40} placeholder="模型名称，例如：横板跳跃战斗" onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') createModel(); if (event.key === 'Escape') setCreating(false); }} />
          <button type="button" className="btn btn-primary" onClick={createModel}>创建</button>
          <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>取消</button>
        </div>
      ) : null}

      <div className="rpg-model-grid">
        {models.map((model) => {
          const budgets = { 1: budgetForTier(model, 1), 2: budgetForTier(model, 2), 3: budgetForTier(model, 3) };
          return (
            <button type="button" className="rpg-model-card" key={model.id} onClick={() => openModel(model.id)}>
              <div className="rpg-model-card-top"><span><FlaskConical size={14} /> RPG / TEXT</span><em>{new Date(model.updatedAt).toLocaleDateString('zh-CN')}</em></div>
              <h2>{model.name}</h2>
              <p>{model.notes || '职业、装备、怪物和战斗规则都保存在这个模型里。'}</p>
              <div className="rpg-model-meta">
                <span>{model.classes.length} 职业</span>
                <span>{model.equipment.length} 装备</span>
                <span>{model.archetypes.length} 怪物</span>
                <span>预算 v1 {budgets[1] ?? 0} / v2 {budgets[2] ?? 0} / v3 {budgets[3] ?? 0}</span>
              </div>
              <div className="rpg-model-card-foot"><span>打开模型 <ChevronRight size={13} /></span><span className="rpg-model-dot" /></div>
            </button>
          );
        })}
      </div>

      <div className="rpg-models-note"><ShieldCheck size={14} /><span>数据先保存在当前浏览器。模型列表、新建和数据编辑都不需要上传 Excel。</span></div>
    </section>
  );
}

function RpgModelDetail({ model, onBack, onChange }: { model: RpgModel; onBack: () => void; onChange: (model: RpgModel) => void }) {
  const navigate = useNavigate();
  const [classId, setClassId] = useState<RpgClassId>(model.classes[0]?.id || 'warrior');
  const [ids, setIds] = useState<Record<RpgSlot, string>>(() => defaultIds(model, model.classes[0]?.id || 'warrior'));
  const [monsterId, setMonsterId] = useState(model.archetypes[0]?.id || 'assassin');
  const [monsterLevel, setMonsterLevel] = useState(1);
  const [copied, setCopied] = useState(false);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [buildInfo, setBuildInfo] = useState<{ base: RpgStat; gear: RpgStat; total: RpgStat; corrections: ClassCorrection; items: ItemStats[]; missing: string[]; forecast: ReturnType<typeof forecastBattle>; monster: ReturnType<typeof generateMonster> } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'equipment' | 'classes' | 'monsters'>('equipment');
  const [test, setTest] = useState<ReturnType<typeof runGuaranteeTest> | null>(null);
  const [testing, setTesting] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const character = model.classes.find((item) => item.id === classId) || model.classes[0];
  const itemsById = useMemo(() => new Map(model.equipment.map((item) => [item.id, item])), [model.equipment]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [battle?.log.length]);

  useEffect(() => {
    if (!playing || !battle || battle.winner) {
      if (battle?.winner) setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setBattle((current) => current ? advanceBattle(current, model.config.defenseCoefficient, model.config.maxRounds) : current);
    }, model.config.autoDelay);
    return () => window.clearTimeout(timer);
  }, [playing, battle, model.config.autoDelay, model.config.defenseCoefficient, model.config.maxRounds]);

  function updateConfig(patch: Partial<RpgModel['config']>) {
    onChange({ ...model, config: { ...model.config, ...patch }, updatedAt: new Date().toISOString() });
    setBattle(null);
    setBuildInfo(null);
    setPlaying(false);
    setTest(null);
  }

  function setClass(next: RpgClassId) {
    setClassId(next);
    setIds(defaultIds(model, next));
    setBattle(null);
    setBuildInfo(null);
    setPlaying(false);
    setError('');
  }

  function setItem(slot: RpgSlot, id: string) {
    setIds((current) => ({ ...current, [slot]: id }));
    setBattle(null);
    setBuildInfo(null);
    setPlaying(false);
    setError('');
  }

  function resolveBuild() {
    const valid: RpgEquipment[] = [];
    const missing: string[] = [];
    for (const slot of SLOTS) {
      const item = itemsById.get(ids[slot]);
      if (!item || item.classId !== classId) missing.push(ids[slot]);
      else valid.push(item);
    }
    return { items: valid, missing } as const;
  }

  function updateBudgetConfig(patch: Partial<Pick<RpgModel['config'], 'baseSetBudget'>> & { multipliers?: Record<number, number> }) {
    const base = Math.max(0, Number(patch.baseSetBudget ?? model.config.baseSetBudget ?? 300));
    const multipliers = patch.multipliers || model.config.tierBudgetMultipliers || { 1: 1, 2: 1.5, 3: 2 };
    const next = {
      ...model,
      config: {
        ...model.config,
        baseSetBudget: base,
        tierBudgetMultipliers: multipliers,
        tierBudgets: { 1: Math.round(base * (multipliers[1] ?? 1)), 2: Math.round(base * (multipliers[2] ?? 1.5)), 3: Math.round(base * (multipliers[3] ?? 2)) },
      },
      updatedAt: new Date().toISOString(),
    };
    onChange(next);
    setBattle(null);
    setBuildInfo(null);
    setPlaying(false);
    setTest(null);
  }

  function updateCorrection(classIdToEdit: RpgClassId, key: keyof ClassCorrection, value: number) {
    onChange({
      ...model,
      classes: model.classes.map((entry) => entry.id === classIdToEdit ? { ...entry, corrections: { ...(entry.corrections || { hp: 1, def: 1, atk: 1, damage: 1 }), [key]: Math.max(0.1, Math.min(5, Number(value) || 1)) } } : entry),
      updatedAt: new Date().toISOString(),
    });
    setBattle(null);
    setBuildInfo(null);
    setPlaying(false);
    setTest(null);
  }

  function resetBattle() {
    setPlaying(false);
    setTest(null);
    const build = resolveBuild();
    setError(build.missing.length ? `未找到 ${build.missing.join('、')}，对应装备属性按 0 计算。` : '');
    const itemStats = build.items.map((item) => calculateItemStats(model, item, 'random'));
    const nextBuild = buildPlayerStats(model, character, itemStats);
    const archetype = model.archetypes.find((item) => item.id === monsterId) || model.archetypes[0];
    const monster = generateMonster(archetype, monsterLevel, model.config.monsterScales?.[monsterLevel] ?? 1);
    const forecast = forecastBattle(nextBuild.total, monster, model.config.defenseCoefficient, nextBuild.corrections.damage);
    setBuildInfo({ ...nextBuild, items: itemStats, missing: build.missing, forecast, monster });
    setBattle(createBattle(character.name, nextBuild.total, monster, model.config.defenseCoefficient, model.config.maxRounds, nextBuild.corrections.damage));
  }

  async function copyModelLink() {
    const url = `${window.location.origin}/planning/models/${encodeURIComponent(model.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt('复制模型链接', url);
    }
  }

  function nextTurn() {
    if (!battle) { resetBattle(); return; }
    if (battle.winner) return;
    setBattle(advanceBattle(battle, model.config.defenseCoefficient, model.config.maxRounds));
  }

  function togglePlay() {
    if (!battle || battle.winner) { resetBattle(); setPlaying(true); return; }
    setPlaying((value) => !value);
  }

  function runTest() {
    setTesting(true);
    window.setTimeout(() => {
      setTest(runGuaranteeTest(model));
      setTesting(false);
    }, 20);
  }

  const selectedArchetype = model.archetypes.find((item) => item.id === monsterId) || model.archetypes[0];
  const playerPreview = battle?.player;
  const monsterPreview = battle?.monster;

  return (
    <section className="rpg-model-detail">
      <header className="rpg-detail-head">
        <button type="button" className="rpg-back" onClick={onBack}><ArrowLeft size={13} /> 模型列表</button>
        <div>
          <span className="eyebrow">RPG MODEL / 数值试炼</span>
          <h1>{model.name}</h1>
        </div>
        <div className="rpg-detail-actions"><button type="button" className="btn btn-ghost" onClick={() => { void copyModelLink(); }}><Link2 size={13} /> {copied ? '已复制' : '复制链接'}</button><a className="btn btn-ghost" href={ANCHOR_DOC} target="_blank" rel="noreferrer"><FileText size={13} /> 锚定理论</a><button type="button" className="btn btn-ghost" onClick={() => navigate('/planning/numeric')}><Table2 size={13} /> Excel 实验台</button></div>
      </header>

      <div className="rpg-workbench">
        <aside className="rpg-build-panel">
          <div className="rpg-panel-kicker">BUILD / 配装</div>
          <label className="rpg-field"><span>职业</span><select value={classId} onChange={(event) => setClass(event.target.value as RpgClassId)}>{model.classes.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
          {SLOTS.map((slot) => (
            <label className="rpg-field" key={slot}><span>{SLOT_NAMES[slot]} ID</span><input value={ids[slot]} onChange={(event) => setItem(slot, event.target.value)} spellCheck={false} placeholder="10-01-01-01-01" /></label>
          ))}
          <div className="rpg-build-actions"><button type="button" className="btn btn-primary" onClick={resetBattle}><RotateCcw size={13} /> 重置</button><button type="button" className="btn btn-ghost" onClick={() => { setTab('equipment'); document.querySelector('.rpg-table-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>查装备表</button></div>
          {error ? <div className="rpg-error">{error}</div> : null}
          <div className="rpg-resolved">
            <span className="rpg-panel-kicker">CURRENT / 当前</span>
            {buildInfo ? (
              <>
                <strong>{character.name} · {battle?.monster.name}</strong>
                <div className="rpg-stat-line rpg-stat-bonus">
                  <span>HP {buildInfo.total.hp}（+{buildInfo.gear.hp}）</span>
                  <span>DEF {buildInfo.total.def}（+{buildInfo.gear.def}）</span>
                  <span>ATK {buildInfo.total.atk}（+{buildInfo.gear.atk}）</span>
                </div>
                <div className="rpg-correction-line">职业补正：HP×{buildInfo.corrections.hp} / DEF×{buildInfo.corrections.def} / ATK×{buildInfo.corrections.atk} / 伤害×{buildInfo.corrections.damage}</div>
                <div className="rpg-item-breakdown">
                  {buildInfo.items.map((item) => <span key={item.id}>{SLOT_NAMES[item.slot]} · {item.hp}/{item.def}/{item.atk}</span>)}
                  {buildInfo.missing.map((id) => <span className="rpg-missing-item" key={id}>{id} · 0/0/0</span>)}
                </div>
              </>
            ) : <p>填入三件装备 ID，点重置后显示基础值与装备加成。</p>}
          </div>
          <label className="rpg-field rpg-notes"><span>模型笔记</span><textarea value={model.notes} rows={4} onChange={(event) => onChange({ ...model, notes: event.target.value, updatedAt: new Date().toISOString() })} placeholder="记录这组数值的目标和结论。" /></label>
        </aside>

        <div className="rpg-main">
          <section className="rpg-config-strip">
            <div className="rpg-budget-summary">基础 {model.config.baseSetBudget ?? 300} · v1 {budgetForTier(model, 1)} / v2 {budgetForTier(model, 2)} / v3 {budgetForTier(model, 3)}</div>
            <label><span>防御系数 K</span><input type="number" min={0.2} max={5} step={0.1} value={model.config.defenseCoefficient} onChange={(event) => updateConfig({ defenseCoefficient: Math.min(5, Math.max(0.2, Number(event.target.value) || 1)) })} /></label>
            <label><span>自动播放</span><input type="range" min={500} max={3000} step={100} value={model.config.autoDelay} onChange={(event) => onChange({ ...model, config: { ...model.config, autoDelay: Number(event.target.value) }, updatedAt: new Date().toISOString() })} /><em>{(model.config.autoDelay / 1000).toFixed(1)}s</em></label>
            <label><span>怪物</span><select value={monsterId} onChange={(event) => { setMonsterId(event.target.value); setBattle(null); setBuildInfo(null); setPlaying(false); }}>{model.archetypes.map((archetype) => <option key={archetype.id} value={archetype.id}>{archetype.name}</option>)}</select></label>
          </section>

          <div className="rpg-formula-strip">
            <span>伤害公式</span><code>max(1, round(攻击 × 100 / (100 + 防御 × K)))</code>
            <em>K = {model.config.defenseCoefficient}</em>
          </div>

          <div className="rpg-budget-strip">
            <label><span>基础预算</span><input type="number" min={0} max={9999} value={model.config.baseSetBudget ?? 300} onChange={(event) => updateBudgetConfig({ baseSetBudget: Math.max(0, Number(event.target.value) || 0) })} /></label>
            {[1, 2, 3].map((tier) => <label key={tier}><span>v{tier} 倍率</span><input type="number" min={0} max={10} step={0.1} value={model.config.tierBudgetMultipliers?.[tier] ?? (tier === 1 ? 1 : tier === 2 ? 1.5 : 2)} onChange={(event) => updateBudgetConfig({ multipliers: { ...(model.config.tierBudgetMultipliers || {}), [tier]: Math.max(0, Number(event.target.value) || 0) } })} /></label>)}
            <em>实际：{budgetForTier(model, 1)} / {budgetForTier(model, 2)} / {budgetForTier(model, 3)}</em>
          </div>

          <div className="rpg-monster-strip">
            <label><span>怪物等级</span><select value={monsterLevel} onChange={(event) => { setMonsterLevel(Number(event.target.value)); setBattle(null); setBuildInfo(null); setPlaying(false); }}>{Array.from({ length: model.config.maxTier }, (_, i) => i + 1).map((tier) => <option key={tier} value={tier}>v{tier}</option>)}</select></label>
            {[1, 2, 3].map((tier) => <label key={tier}><span>v{tier} 系数</span><input type="number" min={0.1} max={5} step={0.1} value={model.config.monsterScales?.[tier] ?? 1} onChange={(event) => { onChange({ ...model, config: { ...model.config, monsterScales: { ...model.config.monsterScales, [tier]: Math.min(5, Math.max(0.1, Number(event.target.value) || 1)) } }, updatedAt: new Date().toISOString() }); setBattle(null); setBuildInfo(null); setPlaying(false); }} /></label>)}
          </div>

          <section className="rpg-table-tabs">
            <div className="rpg-tabs">
              <button type="button" className={tab === 'equipment' ? 'is-active' : ''} onClick={() => setTab('equipment')}><Table2 size={13} /> 装备表</button>
              <button type="button" className={tab === 'classes' ? 'is-active' : ''} onClick={() => setTab('classes')}><FlaskConical size={13} /> 职业</button>
              <button type="button" className={tab === 'monsters' ? 'is-active' : ''} onClick={() => setTab('monsters')}><ShieldCheck size={13} /> 怪物</button>
            </div>
            <div className="rpg-table-wrap">
              {tab === 'equipment' ? (
                <table className="rpg-data-table"><thead><tr><th>ID</th><th>名称</th><th>职业</th><th>等级</th><th>颜色</th><th>部位</th><th>HP</th><th>DEF</th><th>ATK</th></tr></thead><tbody>
                  {model.equipment.map((item) => { const base = calculateItemStats(model, item, 'none'); return <tr key={item.id}><td className="rpg-mono">{item.id}</td><td>{item.name}</td><td>{model.classes.find((entry) => entry.id === item.classId)?.name || item.classId}</td><td>v{item.tier}</td><td>{COLOR_NAMES[item.color]}</td><td>{SLOT_NAMES[item.slot]}</td><td>{base.hp}</td><td>{base.def}</td><td>{base.atk}</td></tr>; })}
                </tbody></table>
              ) : null}
              {tab === 'classes' ? (
                <table className="rpg-data-table rpg-class-table"><thead><tr><th>职业</th><th>权重</th><th>基础 HP</th><th>基础 DEF</th><th>基础 ATK</th><th>HP 补正</th><th>DEF 补正</th><th>ATK 补正</th><th>伤害补正</th></tr></thead><tbody>
                  {model.classes.map((entry) => { const base = classBaseStats(entry); const correction = entry.corrections || { hp: 1, def: 1, atk: 1, damage: 1 }; return <tr key={entry.id}><td>{entry.name}</td><td>{entry.weights.hp} : {entry.weights.def} : {entry.weights.atk}</td><td>{base.hp}</td><td>{base.def}</td><td>{base.atk}</td>{(['hp','def','atk','damage'] as const).map((key) => <td key={key}><input className="rpg-correction-input" type="number" min={0.1} max={5} step={0.05} value={correction[key]} onChange={(event) => updateCorrection(entry.id, key, Number(event.target.value))} /></td>)}</tr>; })}
                </tbody></table>
              ) : null}
              {tab === 'monsters' ? (
                <table className="rpg-data-table"><thead><tr><th>怪物</th><th>等级</th><th>HP</th><th>DEF</th><th>ATK</th></tr></thead><tbody>
                  {model.archetypes.flatMap((archetype) => Array.from({ length: model.config.maxTier }, (_, i) => { const monster = generateMonster(archetype, i + 1, model.config.monsterScales?.[i + 1] ?? 1); return <tr key={monster.name}><td>{archetype.name}</td><td>v{i + 1}</td><td>{monster.hp}</td><td>{monster.def}</td><td>{monster.atk}</td></tr>; }))}
                </tbody></table>
              ) : null}
            </div>
          </section>

          <section className="rpg-guarantee">
            <div><span className="rpg-panel-kicker">BALANCE / 必过检查</span><p>全职业 × 27 种颜色组合 × 同等级怪物 × 最坏 5% 抖动，200 回合内胜利。</p></div>
            <button type="button" className="btn btn-ghost" onClick={runTest} disabled={testing}>{testing ? '测试中…' : '跑必过测试'}</button>
            {test ? <div className={`rpg-test-result${test.failures.length ? ' is-bad' : ' is-good'}`}><strong>{test.wins}/{test.total} 通过</strong>{test.failures.slice(0, 2).map((failure) => <span key={`${failure.classId}-${failure.tier}-${failure.monster}`}>{failure.classId} v{failure.tier} · {failure.monster} · {failure.reason}</span>)}</div> : null}
          </section>
        </div>
      </div>

      <section className="rpg-arena">
        <div className="rpg-arena-head">
          <div><span className="rpg-panel-kicker">TEXT BATTLE / 纯文本战斗</span><h2>{playerPreview ? `${playerPreview.name} vs ${battle?.monster.name}` : '等待配装'}</h2><p>先左栏填 ID，再点重置。自动播放只在战斗开始后生效。</p></div>
          <div className="rpg-arena-actions">
            <button type="button" className="btn btn-primary" onClick={togglePlay}>{playing ? <Pause size={13} /> : <Play size={13} />}{playing ? '暂停' : '自动播放'}</button>
            <button type="button" className="btn btn-ghost" onClick={nextTurn}><SkipForward size={13} /> 下一回合</button>
            <button type="button" className="btn btn-ghost" onClick={resetBattle}><RotateCcw size={13} /> 重置</button>
          </div>
        </div>
        {buildInfo ? (
          <div className="rpg-forecast">
            <div><span>玩家 DPS</span><strong>{buildInfo.forecast.playerDps}</strong><em>/ 回合</em></div>
            <div><span>怪物 DPS</span><strong>{buildInfo.forecast.monsterDps}</strong><em>/ 回合</em></div>
            <div><span>玩家 TTK</span><strong>{buildInfo.forecast.playerTtk}</strong><em>回合</em></div>
            <div><span>怪物 TTK</span><strong>{buildInfo.forecast.monsterTtk}</strong><em>回合</em></div>
            <p>玩家先手 · {buildInfo.forecast.playerTtk} ≤ {buildInfo.forecast.monsterTtk} → 预计{buildInfo.forecast.winner === 'player' ? '玩家胜' : '玩家败'}</p>
          </div>
        ) : null}
        <div className="rpg-combatants">
          <Combatant side={playerPreview} gear={buildInfo?.gear} label="玩家" color="player" />
          <span className="rpg-versus">VS</span>
          <Combatant side={monsterPreview} label="怪物" color="monster" />
        </div>
        <div className="rpg-log" ref={logRef}>
          {battle ? battle.log.length ? battle.log.map((event, index) => (
            <div className={`rpg-log-line${event.actor === 'monster' ? ' is-monster' : ''}`} key={`${event.round}-${event.actor}-${index}`}>
              <span>第 {event.round} 回合</span><p>{event.text}</p><em>目标 HP {event.targetHp}</em>
            </div>
          )) : <p className="rpg-log-empty">战斗已准备，点「下一回合」或「自动播放」。</p> : <p className="rpg-log-empty">还没有战斗。填入 ID 后点重置。</p>}
          {battle?.winner ? <div className={`rpg-winner is-${battle.winner}`}>{battle.winner === 'player' ? '玩家胜利' : battle.winner === 'timeout' ? '超过 200 回合' : '玩家失败'}</div> : null}
        </div>
        <div className="rpg-arena-foot"><span>当前怪物：{selectedArchetype.name} · 等级 {monsterLevel}</span><span>200 回合上限 · 玩家先手</span></div>
      </section>

      <section className="rpg-formula-notes">
        <div className="rpg-formula-notes-head"><span className="rpg-panel-kicker">RULES / 公式与规则</span><h2>这一局是怎么算出来的</h2></div>
        <div className="rpg-formula-grid">
          <article><h3>装备预算</h3><p>基础预算 300，按品级自动升级：v1 300 / v2 450 / v3 600。三件平均分，余数按最大余数法，平局护甲 → 头盔 → 鞋子。</p><code>每件 = 全套预算 / 3</code></article>
          <article><h3>单件分配</h3><p>职业 40%，装备 60%。装备内部再分：部位 60%、颜色 40%。</p><code>职业 40% + 部位 36% + 颜色 24%</code><p>颜色：红 6:2:2 / 绿 2:6:2 / 蓝 2:2:6。</p></article>
          <article><h3>职业补正</h3><p>在基础 + 装备总值上应用；伤害补正是最终伤害倍率。</p><code>HP ×{character.corrections?.hp ?? 1} / DEF ×{character.corrections?.def ?? 1} / ATK ×{character.corrections?.atk ?? 1} / 伤害 ×{character.corrections?.damage ?? 1}</code></article>
          <article><h3>伤害公式</h3><p>当前防御系数 K = {model.config.defenseCoefficient}。</p><code>max(1, round(攻击 × 100 / (100 + 防御 × K)))</code><p>玩家的伤害补正再乘在攻击上。</p></article>
          <article><h3>怪物生成</h3><p>不再叠加等级成长。怪物基础值 × 类型系数 × 品级系数。</p><code>HP = 120 × 类型系数 × 品级系数</code><p>DEF = 20 × 类型系数 × 品级系数<br />ATK = 24 × 类型系数 × 品级系数</p></article>
          <article><h3>DPS / TTK</h3><p>DPS 是每回合伤害，不是实时秒伤。</p><code>DPS = max(1, round(攻击 × 100 / (100 + 防御 × K)))<br />TTK = ceil(目标生命 / DPS)</code><p>玩家先手；玩家 TTK ≤ 怪物 TTK 时玩家胜。</p></article>
          <article><h3>装备 ID 字段</h3><p>五段固定，短横线只用于阅读。</p><code>10-等级-颜色-部位-职业</code><p>10 装备 · 等级 01/02/03<br />颜色 01 红 / 02 蓝 / 03 绿<br />部位 01 头盔 / 02 护甲 / 03 鞋子<br />职业 01 战士 / 02 法师 / 03 坦克</p></article>
          <article><h3>必过条件</h3><p>全职业、27 种颜色组合、同等级怪物、最坏 5% 抖动，200 回合内玩家胜利。</p><code>玩家先手 · 200 回合上限</code></article>
        </div>
      </section>
    </section>
  );
}

function Combatant({ side, gear, label, color }: { side?: BattleState['player']; gear?: RpgStat; label: string; color: 'player' | 'monster' }) {
  return (
    <div className={`rpg-combatant is-${color}`}>
      <span>{label}</span>
      <strong>{side?.name || '—'}</strong>
      <div className="rpg-hp-line"><i style={{ width: `${side ? Math.max(0, (side.hp / side.maxHp) * 100) : 0}%` }} /></div>
      <div className="rpg-stat-line">{side ? <><span>HP {side.hp}/{side.maxHp}{gear ? `（+${gear.hp}）` : ''}</span><span>DEF {side.def}{gear ? `（+${gear.def}）` : ''}</span><span>ATK {side.atk}{gear ? `（+${gear.atk}）` : ''}</span></> : <span>等待开始</span>}</div>
    </div>
  );
}
