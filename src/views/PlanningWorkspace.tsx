import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpenCheck,
  Calculator,
  ClipboardList,
  Download,
  FileText,
  FlaskConical,
  Gamepad2,
  LockKeyhole,
  Map,
  Swords,
  Workflow,
} from 'lucide-react';
import '../styles/planning.css';

const RULES_URL = `/docs/${encodeURIComponent('策划文档拆分与生成规则.md')}`;

const tools = [
  {
    id: 'numeric',
    title: '数值策划',
    icon: Calculator,
    eyebrow: 'NUMERIC',
    description: '新建 RPG 文本模型，或上传 xlsx 在本地场景里改参数、看公式重算和趋势。',
    status: '模型 + 实验台',
  },
  {
    id: 'system',
    title: '系统策划',
    icon: Workflow,
    eyebrow: 'SYSTEM',
    description: '系统规则、功能拆解、流程图和依赖关系。让文档和规则表放在同一个项目里。',
    status: '即将接入',
  },
  {
    id: 'combat',
    title: '战斗策划',
    icon: Swords,
    eyebrow: 'COMBAT',
    description: '战斗公式、单位属性、TTK 与模拟。把“手感”拆成可以验证的参数。',
    status: '即将接入',
  },
  {
    id: 'level',
    title: '关卡策划',
    icon: Map,
    eyebrow: 'LEVEL',
    description: '关卡节奏、难度曲线、敌人配置与奖励投放。把一关的体验拆成可调整的节点。',
    status: '即将接入',
  },
  {
    id: 'prototype',
    title: '实现原型',
    icon: Gamepad2,
    eyebrow: 'PROTOTYPE',
    description: '选择职业、收集装备、推进七关。登录后云端保存，游客可试玩。',
    status: '可游玩',
  },
];

export function PlanningWorkspace({ guest }: { guest: boolean }) {
  const navigate = useNavigate();
  return (
    <section className="planning-workspace">
      <header className="planning-hero">
        <div>
          <span className="eyebrow"><ClipboardList size={12} /> PLANNING / 策划工作台</span>
          <h1>把想法变成<br /><em>可推演的系统。</em></h1>
          <p>
            文档负责解释，表格负责计算，场景负责比较。
            数值、系统、战斗、关卡四类策划共用同一套版本和项目结构。
          </p>
        </div>
        <div className="planning-access">
          <span className={guest ? 'planning-badge is-guest' : 'planning-badge is-member'}>
            {guest ? <LockKeyhole size={13} /> : <BookOpenCheck size={13} />}
            {guest ? '游客可浏览' : '已登录 · 可使用'}
          </span>
          <strong>{guest ? '先看看工作台怎么组织' : '本地数值模型已就位'}</strong>
          <span>{guest ? '游客可以预览；登录后模型和草稿会保存在当前浏览器。' : '新建 RPG 模型直接试算，Excel 工作簿仍可上传实验。'}</span>
        </div>
      </header>

      <div className="planning-grid">
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <article className="planning-card" key={tool.id} data-planning-tool={tool.id}>
              <div className="planning-card-head">
                <span className="planning-icon"><Icon size={19} /></span>
                <span className="planning-eyebrow">{tool.eyebrow}</span>
                <em>{tool.status}</em>
              </div>
              <h2>{tool.title}</h2>
              <p>{tool.description}</p>
              <div className="planning-card-foot">
                <span>
                  {tool.id === 'prototype' ? <Gamepad2 size={12} /> : <FlaskConical size={12} />}
                  {tool.id === 'prototype' ? '职业 / 七关 / 云存档' : '基准 / 场景 / 对比'}
                </span>
                {tool.id === 'numeric' ? (
                  <button type="button" className="planning-card-open" onClick={() => navigate('/planning/models')}>
                    打开模型 <ArrowUpRight size={13} />
                  </button>
                ) : tool.id === 'prototype' ? (
                  <button type="button" className="planning-card-open" onClick={() => navigate('/planning/prototypes')}>
                    进入原型 <ArrowUpRight size={13} />
                  </button>
                ) : (
                  <span className="planning-card-state">
                    即将接入 <ArrowUpRight size={13} />
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <section className="planning-rules">
        <div className="planning-rules-icon"><FileText size={20} /></div>
        <div className="planning-rules-copy">
          <span className="eyebrow">STANDARD / 上传规范</span>
          <h2>文档拆分与生成规则</h2>
          <p>
            后续策划文档、数值表和工作簿都按这份规则拆分、命名和上传。
            规则文档也保存在网站中，可随时查看或下载，避免本地文件丢失。
          </p>
        </div>
        <div className="planning-rules-actions">
          <a className="btn btn-primary" href={RULES_URL} download>
            <Download size={14} /> 下载 Markdown
          </a>
          <a className="btn btn-ghost" href={RULES_URL} target="_blank" rel="noreferrer">
            查看原文 <ArrowUpRight size={13} />
          </a>
        </div>
      </section>

      <div className="planning-note">
        <strong>上传约定</strong>
        <span>一个项目一个文件夹 · 一篇文档一个主题 · 一个模型一个工作簿 · 原始基准只读</span>
      </div>
    </section>
  );
}
