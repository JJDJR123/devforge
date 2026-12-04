> **历史快照。** 本文件记录 2026-11-20 的 AI 知识库状态，不是现行交接入口。
> 现行交接手册见 [`docs/handover/README.md`](handover/README.md)。

# HANDOFF · AI 知识库（2026-11-20 · 已上线）

> 给下一个对话的你：知识库已接入 AI 检索、MCP、导出和深链，本地测试通过，**已提交并上线**。
> 先读这份，再继续做批量审核、过期标记或冲突检测。

---

## 0. 一句话状态

后端（表 + 接口）和前端（页面 + 侧栏入口）都已写完并本地跑通，
**卡在"是否继续"这一决策上**，用户要求先停，去做早上那件（编辑器样式范围测试）。

验证状态：
- ✅ `node --check server/*.js` 通过
- ✅ `tsc --noEmit` 通过（退出码 0）
- ✅ `vite build` 通过
- ✅ 接口用 curl 实测通过（建条目 / 发布 / 检索 / token / 无凭证 401）
- ✅ 前端 UI 已用 Playwright 实测（复核时修复了新建按钮）
- ✅ 已提交 `02efed6` 并上线；线上 `/api/kb/search` 无 token 返回 401，说明路由和鉴权已生效。

---

## 1. 改了什么（git status 可见）

```
 M server/db.js                  +225  迁移 v9 + KB 数据函数
 M server/index.js               +145  /api/kb/* 路由 + token 鉴权
 M src/api.ts                    +39   kbApi 客户端
 M src/types.ts                  +43   KbDoc / KbStats / KbSearchHit
 M src/components/Shell.tsx      +2    路由 /kb
 M src/components/Sidebar.tsx    +9    侧栏「知识库」入口（更新公告下面）
 M src/styles/global.css         +60   .kb-* 样式
?? src/views/KnowledgeView.tsx   新文件，知识库页面
?? tools/e2e-kb.mjs              新文件，e2e 测试（未跑）
```

约 523 行新增，**0 行删除**（没动既有逻辑）。

---

## 2. 数据模型

迁移 `user_version 8 → 9`，新表 `kb_docs`：

| 字段 | 说明 |
| --- | --- |
| `kind` | `recipe` 配方 / `rule` 规则 / `fact` 事实 / `reference` 参考 |
| `status` | `draft` 待审 / `published` 已发布 / `archived` 已归档 |
| `title, summary, body_md` | 正文 markdown |
| `tool` | 工具链，如「豆包 / ComfyUI / Blender 5.2」 |
| `prompt` | 可复用提示词（单独一列，方便检索时直接给 AI） |
| `tags` / `search_text` | 标签 / 统一小写检索文本 |
| `source, source_ref` | 来源（manual / codex / ai）+ 对话或链接 |
| `version, supersedes_id` | 版本号 / 取代关系（预留，未做 UI） |
| `verified_at` | 发布时写入，给「可能过期」判断用 |

**核心规则：`searchKbPublished()` 只查 `status='published'`** —— 草稿永远不进 AI 检索，
这是防止「AI 引用自己刚编的东西」的那道闸门。

---

## 3. 接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/kb` | 管理员 | 列表（`status` / `kind` / `q` 过滤） |
| GET | `/api/kb/stats` | 管理员 | 各状态计数 |
| GET | `/api/kb/:id` | 管理员 | 单条 |
| POST | `/api/kb` | 管理员 | 新建 |
| PATCH | `/api/kb/:id` | 管理员 | 更新（version 自增） |
| POST | `/api/kb/:id/status` | 管理员 | 通过/归档 |
| DELETE | `/api/kb/:id` | 管理员 | 删除 |
| GET | `/api/kb/search` | 管理员 **或** Bearer token | **AI 检索入口，只返回已发布** |
| POST | `/api/kb/propose` | 管理员 **或** Bearer token | AI 提交草稿（强制 draft） |
| GET/POST | `/api/kb/token` | 管理员 | 查看 / 轮换 token |

token 存在 `settings.kbToken`，32 字符，`Authorization: Bearer <token>`。

---

## 4. 本地怎么验证（服务已停，需自己起）

```powershell
cd A:\大肥鱼工作区\devforge
node server/index.js            # 监听 3001

# 登录拿会话
$lb = '{"username":"<本地管理员>","password":"<本地密码>"}'
# 然后：
#   GET  /api/kb
#   POST /api/kb           {title, kind, summary, bodyMd, tool, prompt, tags}
#   POST /api/kb/:id/status {status:"published"}
#   GET  /api/kb/search?q=像素     ← 发布前 0 条，发布后可见
#   GET  /api/kb/token             → 拿 token
#   POST /api/kb/propose  + Bearer token → 生成 draft
```

前端：`http://127.0.0.1:3001/kb`（dist 已构建，直接可用）。

**本地测试账号**：使用本地开发库的测试管理员；不要把测试密码写进仓库。
`data/devforge.db` 里会有测试条目，便于验证草稿/已发布/检索。

---

## 5. 如果决定回滚

```powershell
git checkout -- server/db.js server/index.js src/api.ts src/types.ts ^
  src/components/Shell.tsx src/components/Sidebar.tsx src/styles/global.css
Remove-Item src/views/KnowledgeView.tsx, tools/e2e-kb.mjs

# 数据库：删表并把版本退回 8
node -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('data/devforge.db');db.exec('DROP TABLE IF EXISTS kb_docs; PRAGMA user_version = 8;');"
```

注意：`data/` 在 .gitignore 里，回滚代码不会动数据。

---

## 6. 还没做（按优先级）

1. **批量审核**：收件箱现在只能一条条点，草稿多了会累
2. **过期标记**：`verified_at` 已存，但没做「90 天未验证 → stale」的逻辑与提示
3. **冲突检测**：`supersedes_id` 预留，未做入库时比对
4. **移动端 / 上传附件**：还没做

---

## 7. 待用户拍板的问题（下次接着问）

1. 知识库的「规则」现在其实没有——用户说内容是 AIGC 配方（风格怎么生成、动作怎么做、
   特效怎么控制 Blender），不是约束。要不要把 `kind` 收窄成 `recipe / fact`，
   去掉 `rule`，避免以后混淆？
2. 公司数据合规：知识库放在个人阿里云，配方里如果带公司资产截图/代码怎么办？
3. 审核粒度：能不能接受「一条条点通过」，还是必须批量？

---

## 8. 复核结果（2026-11-20）

- **新建条目按钮无效**：startNew() 原来把 draft 设成空对象，界面仍走空状态，标题输入框不出现。已改成新建时带「未命名条目」标题。
- **token 复制走 navigator.clipboard**：HTTP 下会失败；已改用项目统一的 copyText()。
- **MCP 环境变量名 typo**：DEVF0RGE_KB_TOKEN → DEVFORGE_KB_TOKEN。
- **e2e 两个测试自身的问题**：
  - 无凭证请求默认带 cookie，永远返回 200；已改成 credentials: omit。
  - 草稿搜索用了宽泛的「测试配方」，会命中旧测试数据；已改成用当次唯一标题。
- 复核后 tsc、vite build 通过；tools/e2e-kb.mjs 全部通过（10/10）。

### 本轮已完成

- AI 助手已调用 `searchKbPublished()`，草稿不会进入上下文。
- MCP server 已实现，桌面 Codex 可 `kb_search` / `kb_propose`。
- `/api/export` 已包含 `kb_docs`。
- 已提交 `02efed6` 并上线。

---

## 9. 继续实现后的状态（2026-11-20）

- AI 助手已接入 `searchKbPublished()`：DeepSeek 上下文现在包含已发布知识库条目，草稿仍不会进入。
- AI 回复来源会区分 `page` / `kb`，点击知识库来源会打开 `/kb?doc=<id>`。
- 新增本地 MCP：`tools/kb-mcp.mjs`，提供 `kb_search` / `kb_propose`；配置见 `docs/MCP-KB.md`。
- `/api/export` 现在包含 `kbDocs`。
- 知识库页面支持 `?doc=` 深链打开。
- 本地验证：`tsc`、`vite build`、`tools/e2e-kb.mjs` 10/10、MCP initialize/search/propose、mock AI 上下文。

### 上线后已确认

- `02efed6` 已推送，自动更新已重启服务。
- 线上资源已切换，`/api/health` 正常。
- `/api/kb/search` 无 token 返回 401。
- `/kb` 仅管理员可用；MCP token 在页面里生成。