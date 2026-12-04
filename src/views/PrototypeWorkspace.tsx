import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Boxes,
  Gamepad2,
  Map,
  ShieldCheck,
  Swords,
  Workflow,
} from 'lucide-react';
import '../styles/prototype.css';

const prototypes = [
  {
    id: 'rpg',
    title: 'RPG 回合制小游戏',
    kind: 'PLAYABLE',
    icon: Gamepad2,
    status: '可游玩',
    description: '选职业、刷装备、打七关。每件掉落有永久 ±5% 实例浮动，登录后云存档。',
    meta: '3 职业 · 7 关 · 云存档',
    action: '打开游戏',
    path: '/planning/games/rpg',
  },
  {
    id: 'system',
    title: '系统原型',
    kind: 'SYSTEM',
    icon: Workflow,
    status: '制作中',
    description: '把系统规则、资源循环和依赖关系做成可以点的流程，而不只是看文档。',
    meta: '资源循环 · 依赖图 · 状态机',
    action: '待接入',
    path: '',
  },
  {
    id: 'combat',
    title: '战斗原型',
    kind: 'COMBAT',
    icon: Swords,
    status: '制作中',
    description: '单独验证战斗节奏、技能窗口和数值手感，不塞进完整游戏流程。',
    meta: '时间轴 · 伤害 · 反馈',
    action: '待接入',
    path: '',
  },
  {
    id: 'level',
    title: '关卡原型',
    kind: 'LEVEL',
    icon: Map,
    status: '制作中',
    description: '用节点和波次试关卡节奏、难度曲线和奖励投放。',
    meta: '节点 · 波次 · 难度',
    action: '待接入',
    path: '',
  },
];

export function PrototypeWorkspace() {
  const navigate = useNavigate();
  const playable = prototypes.filter((item) => item.path);
  const building = prototypes.filter((item) => !item.path);

  function renderCard(prototype: typeof prototypes[number]) {
    const Icon = prototype.icon;
    const available = Boolean(prototype.path);
    return (
      <article className={`prototype-card${available ? ' is-playable' : ''}`} key={prototype.id}>
        <div className="prototype-card-head">
          <span className="prototype-icon"><Icon size={18} /></span>
          <span className="prototype-kind">{prototype.kind}</span>
          <em>{prototype.status}</em>
        </div>
        <h2>{prototype.title}</h2>
        <p>{prototype.description}</p>
        <div className="prototype-card-meta">{prototype.meta}</div>
        <div className="prototype-card-foot">
          <span>{available ? '页面内卡片运行' : '尚未封装'}</span>
          {available ? (
            <button type="button" onClick={() => navigate(prototype.path)}>
              {prototype.action} <ArrowUpRight size={13} />
            </button>
          ) : (
            <span className="prototype-disabled">待接入</span>
          )}
        </div>
      </article>
    );
  }

  return (
    <section className="prototype-workspace">
      <header className="prototype-hero">
        <span className="eyebrow"><Boxes size={12} /> PROTOTYPE / 实现原型</span>
        <h1>先做能玩的<br /><em>一小块。</em></h1>
        <p>
          这里不是直接打开某一款游戏，而是原型目录。
          每个原型验证一件事，能玩之后再决定是否拼进完整作品。
        </p>
        <div className="prototype-hero-meta">
          <span><Gamepad2 size={12} /> 页内卡片</span>
          <span><ShieldCheck size={12} /> 账号云存档</span>
          <span><Boxes size={12} /> 一次验证一个机制</span>
        </div>
      </header>

      <section className="prototype-section">
        <div className="prototype-section-head">
          <span>01 / PLAYABLE</span>
          <h2>已封装原型</h2>
          <p>可以现在打开试玩的块。</p>
        </div>
        <div className="prototype-grid">{playable.map(renderCard)}</div>
      </section>

      <section className="prototype-section">
        <div className="prototype-section-head">
          <span>02 / IN PROGRESS</span>
          <h2>制作中</h2>
          <p>先把机制跑通，再决定要不要做成完整游戏。</p>
        </div>
        <div className="prototype-grid">{building.map(renderCard)}</div>
      </section>

      <section className="prototype-note">
        <div>
          <span>PROTOTYPE RULE / 原型规则</span>
          <h2>一次只验证一个机制</h2>
        </div>
        <p>
          原型先回答“这个玩法是否成立”，而不是一次做成完整产品。
          能玩的块再接入正式数值、账号存档和作品入口。
        </p>
      </section>
    </section>
  );
}
