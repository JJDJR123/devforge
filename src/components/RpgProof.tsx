import type { CoefficientComparison, GuaranteeMatrix, RpgColor, RpgModel } from '../planning/rpgModel';
import { COLOR_CODES, COLOR_NAMES, SLOT_NAMES, budgetForTier } from '../planning/rpgModel';
import '../styles/rpg-proof.css';

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function cellKey(classId: string, colors: Record<string, string>): string {
  return `${classId}-${colors.helmet}-${colors.armor}-${colors.boots}`;
}

export function ProofSummary({ model, matrix }: { model: RpgModel; matrix: GuaranteeMatrix }) {
  const worst = matrix.worst;
  const conclusion = matrix.allPass
    ? `${matrix.total}/${matrix.total} 全胜`
    : `${matrix.passes}/${matrix.total} 格全胜`;
  const worstText = worst
    ? `${worst.className} · ${[worst.colors.helmet, worst.colors.armor, worst.colors.boots].map((color) => COLOR_NAMES[color as RpgColor]).join('/')} · v${worst.worstTier}，最差余量 ${signed(worst.margin)} 回合`
    : '当前模型没有可测试的装备组合';

  return (
    <section className="rpg-proof-summary" aria-label="必过目标摘要">
      <div className="rpg-proof-summary-head">
        <span className="rpg-panel-kicker">PROOF / 必过目标</span>
        <span className="rpg-proof-badge">独立入口 · 游客可访问</span>
      </div>
      <p>
        目标：{model.classes.length} 职业 × 27 种颜色组合 × {model.config.maxTier} 个品级，在最坏 {Math.round(model.config.jitter * 100)}% 抖动下全部可通关。
        约束：玩家先手、{model.config.maxRounds} 回合上限；每格取同品级三种怪物的最差一场。
        结论：{conclusion}，最差三格已标红；{worstText}。余量 = 怪物 TTK − 玩家 TTK。
      </p>
      <div className="rpg-proof-stats">
        <div><strong>{matrix.total}</strong><span>颜色格</span></div>
        <div><strong>{matrix.totalBattles}</strong><span>场最坏战斗</span></div>
        <div><strong>{worst ? signed(worst.margin) : '—'}</strong><span>最差余量 / 回合</span></div>
        <div><strong>{matrix.passes}</strong><span>全胜格</span></div>
      </div>
    </section>
  );
}

export function GuaranteeMatrix({ model, matrix }: { model: RpgModel; matrix: GuaranteeMatrix }) {
  const colors = Object.keys(COLOR_CODES) as RpgColor[];
  const cells = new Map(matrix.cells.map((cell) => [cellKey(cell.classId, cell.colors), cell]));
  const worstKeys = new Set(matrix.worstCells.map((cell) => cellKey(cell.classId, cell.colors)));
  const rows = colors.flatMap((helmet) => colors.flatMap((armor) => colors.map((boots) => ({ helmet, armor, boots }))));

  return (
    <section className="rpg-proof-panel">
      <div className="rpg-proof-panel-head">
        <div>
          <span className="rpg-panel-kicker">MATRIX / 必过测试结果</span>
          <p>每格是 3 品级 × 3 怪物的最差结果。数字为余量（怪物 TTK − 玩家 TTK），`T` 为玩家击杀所需回合。</p>
        </div>
        <span className="rpg-proof-legend"><i /> 最差三格</span>
      </div>
      <div className="rpg-matrix-wrap">
        <table className="rpg-matrix">
          <thead>
            <tr>
              <th>头盔 / 护甲 / 鞋</th>
              {model.classes.map((character) => <th key={character.id}>{character.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.helmet}-${row.armor}-${row.boots}`}>
                <th>{[row.helmet, row.armor, row.boots].map((color) => COLOR_NAMES[color]).join(' / ')}</th>
                {model.classes.map((character) => {
                  const cell = cells.get(cellKey(character.id, row));
                  if (!cell) return <td key={character.id} className="is-missing">—</td>;
                  const isWorst = worstKeys.has(cellKey(character.id, row));
                  return (
                    <td
                      key={character.id}
                      className={isWorst ? 'is-worst' : cell.margin < 0 ? 'is-fail' : ''}
                      title={`${cell.className} ${row.helmet}/${row.armor}/${row.boots} · 最差 ${cell.worstMonster} · 玩家 ${cell.playerTtk}T / 怪物 ${cell.monsterTtk}T`}
                    >
                      <strong>{signed(cell.margin)}</strong>
                      <em>{cell.playerTtk}T</em>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rpg-matrix-foot">
        <span>全胜格 {matrix.passes}/{matrix.total}</span>
        <span>胜场 {matrix.wonBattles}/{matrix.totalBattles}</span>
        <span>余量 = 怪物 TTK - 玩家 TTK</span>
      </div>
    </section>
  );
}

export function CoefficientCounterexample({
  comparison,
  sharpComparison,
}: {
  comparison: CoefficientComparison;
  sharpComparison: CoefficientComparison;
}) {
  const renderBlock = (data: CoefficientComparison, tone: 'normal' | 'sharp') => {
    const worst = data.worstClass;
    if (!worst) return null;
    const delta = worst.toMargin - worst.fromMargin;
    const direction = delta >= 0 ? `反而增加 ${delta} 回合` : `掉 ${Math.abs(delta)} 回合`;
    const firstToFail = data.rows.find((row) => row.toMargin < 0) || null;
    return (
      <div className={`rpg-counterexample-block is-${tone}`}>
        <div className="rpg-counterexample-block-head">
          <strong>K {data.from} → {data.to}</strong>
          <em>{firstToFail ? `${firstToFail.className} 先崩` : '无职业崩'}</em>
        </div>
        <p>
          {worst.className} 变化最大：余量 {signed(worst.fromMargin)} → {signed(worst.toMargin)}，
          {direction}。
          {data.toWorst ? ` 全表最差 ${signed(data.toWorst.margin)} 回合。` : ''}
        </p>
        <div className="rpg-counterexample-table">
          {data.rows.map((row) => (
            <div key={row.classId}>
              <span>{row.className}</span>
              <strong>{signed(row.fromMargin)} → {signed(row.toMargin)}</strong>
              <em>{row.drop >= 0 ? `−${row.drop}` : `+${Math.abs(row.drop)}`}</em>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section className="rpg-counterexample">
      <div className="rpg-proof-panel-head">
        <div>
          <span className="rpg-panel-kicker">PARAM TEST / 参数反例</span>
          <p>同一套 81 格矩阵，只改防御系数 K。数字是余量，不是伤害。</p>
        </div>
      </div>
      {renderBlock(comparison, 'normal')}
      {renderBlock(sharpComparison, 'sharp')}
      <p className="rpg-counterexample-note">
        实测结论：K 调高会同时降低双方伤害，当前数据下反而保护玩家，不能制造崩溃；
        真正压余量的是把 K 调低。这个结果和“K 越大越危险”的直觉相反，保留下来作为参数方向的证据。
      </p>
    </section>
  );
}

export function ParameterReasons({ model }: { model: RpgModel }) {
  const budgets = [1, 2, 3].map((tier) => budgetForTier(model, tier));
  return (
    <section className="rpg-param-reasons">
      <div className="rpg-proof-panel-head">
        <div>
          <span className="rpg-panel-kicker">WHY / 参数来源</span>
          <p>每个数字都对应一个约束，不是随手填的。</p>
        </div>
      </div>
      <div className="rpg-param-reason-grid">
        <article>
          <h3>{budgets.join(' / ')}</h3>
          <p>三品级按 1 / 1.5 / 2 倍递增，每档约 +50%，保留三档体感又避免指数爆炸。</p>
          <code>v1 / v2 / v3 = base × multiplier</code>
        </article>
        <article>
          <h3>颜色 6 : 2 : 2</h3>
          <p>红色给主属性 60%，蓝绿各 20%，让主色有明确收益，混色也不至于完全等价。</p>
          <code>红 6:2:2 · 绿 2:6:2 · 蓝 2:2:6</code>
        </article>
        <article>
          <h3>职业 40% / 装备 60%</h3>
          <p>职业决定底盘差异，装备承担主要成长；换职业有手感，换装备有提升，避免任一方无感。</p>
          <code>职业 40% + 部位 36% + 颜色 24%</code>
        </article>
      </div>
    </section>
  );
}

export function ModelBoundary({ model }: { model: RpgModel }) {
  return (
    <section className="rpg-boundary">
      <div>
        <span className="rpg-panel-kicker">BOUNDARY / 边界</span>
        <h3>这是预算与保底验证，不是完整战斗系统</h3>
      </div>
      <p>
        有意收窄：不含暴击、技能、速度轴、怪物 AI、控制/闪避/装备特效。
        当前只验证三角色、三颜色、三品级在玩家先手、{model.config.maxRounds} 回合上限、最坏 {Math.round(model.config.jitter * 100)}% 抖动下能否完成击杀。
      </p>
    </section>
  );
}
