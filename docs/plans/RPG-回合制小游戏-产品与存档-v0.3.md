# RPG 回合制小游戏 · 产品形态与存档 v0.3

> 数值基准：`RPG回合制小游戏-当前数值-v2-含5%浮动.md`  
> 产品/UI/存档基准：本文  
> 旧规划书 v0.2 中与本文件冲突的入口、存档、页面形态，以本文为准。  
> 状态：待实现，不是已上线功能。

---

## 0. 一句话

游戏放在**策划工作台**，入口是一张名为「实现原型」的卡片；点开后，游戏本体在**页内一张大卡片**里运行；下方固定展示「这一局是怎么算出来的」公式区。

存档不再只放浏览器：

```text
登录用户 → 云端一份当前存档，跟随账号
游客     → 可以试玩，但不保存
```

---

# 1. 放在哪

## 1.1 入口

在策划工作台新增一张卡片：

```text
标题：实现原型
位置：策划工作台卡片区
```

它不是一级导航，不占侧栏模块，不新建“游戏”大栏目。

点击卡片进入：

```text
/planning/games/rpg
```

管理端和公开站都要挂载这个路由。

## 1.2 页面结构

```text
策划工作台
  → 卡片「实现原型」
    → /planning/games/rpg
      → 页内大卡片：游戏窗口
      → 卡片下方：这一局是怎么算出来的
```

不要做成全屏游戏页。  
不要做成点击后弹窗盖住整个页面。  
游戏窗口本身就是一张大卡片。

## 1.3 卡片视觉

沿用现有宣纸/朱砂体系：

- 外卡片：纸面底、细边框、轻微阴影
- 卡片头部：标题、当前关卡、当前职业、保存状态
- 卡片主体：游戏画面（地图/战斗/掉落/背包/结算）
- 卡片底部：返回策划工作台、保存状态
- 卡片下方：公式区

建议：

```text
最大宽度 1080px
卡片圆角 10–12px
内部有独立状态栏
移动端单列，不横向溢出
```

---

# 2. 游戏窗口卡片

## 2.1 卡片内部状态

```text
map        关卡地图
battle     战斗
loot       掉落三选一
rest       层末回满/换装
defeat     失败
victory    通关
```

状态切换不离开 `/planning/games/rpg`，只切换卡片内容。

## 2.2 战斗卡片

必须包含：

- 玩家 HP、ATK、DEF、SPD、暴击率
- 2 只怪 / 3 个怪物位；巨魔占 2 位
- 手动目标高亮
- 行动条未来顺序
- 攻击按钮
- 战斗日志
- 200 行动计数

## 2.3 卡片内不要做的

- 不要跳转到另一个全屏页面
- 不要用浏览器原生 prompt/confirm 做核心流程
- 不要把公式塞进战斗卡片内部
- 公式在卡片下方独立区域

---

# 3. 存档跟随用户

## 3.1 基本规则

| 用户 | 是否能玩 | 是否保存 |
| --- | --- | --- |
| 游客 | 可以试玩 | 不保存；刷新/关闭即丢失 |
| 成员 reader | 可以玩 | 云端保存，跟随账号 |
| 管理员 admin | 可以玩 | 云端保存，跟随账号 |

- 游客不弹强制登录；卡片顶部显示“游客试玩 · 不保存”。
- 登录用户自动读取自己的当前存档。
- 一个用户、一个游戏、**一个当前存档**。
- 开始新局会覆盖旧局，必须二次确认。
- 不做多槽位，不做按职业分槽。

## 3.2 存档内容

保存的是运行状态，不是公式结果：

```ts
type GameSave = {
  version: 1;
  gameId: 'rpg';
  seed: string;
  classId: 'warrior' | 'mage' | 'tank';
  stage: number;       // 1–7
  wave: number;        // 1–3
  hp: number;
  equipped: Record<Slot, ItemInstance | null>;
  bag: ItemInstance[]; // max 10
  status: 'map' | 'battle' | 'loot' | 'rest' | 'defeat' | 'victory';
  stats: {
    actions: number;
    crits: number;
    damage: number;
    drops: number;
    startedAt: number;
  };
  updatedAt: string;
  revision: number;
};
```

- 装备实例必须保存**浮动后的实际属性**，不能只存 ID 再重掷。
- 同一 ID 不同实例靠 `uid` 区分。
- 存档不存公式常量；常量从代码/当前数值 v2 读取。

## 3.3 保存时机

只在稳定检查点保存：

```text
进入关卡第 1 小结前
每个小结胜利、掉落结算后
层末换装后
回到地图时
通关/失败结算后
```

不在玩家攻击动画、怪物行动、掉落掷骰中输入一半时保存。

如果刷新发生在战斗中：

```text
恢复到该小结开始
不保留半场 HP
```

不要恢复一个“打到一半”的战斗。

## 3.4 云端接口

需要服务端表和 API，不能继续只靠 localStorage。

### 表

```sql
CREATE TABLE IF NOT EXISTS game_saves (
  user_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  state TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
```

### API

```text
GET    /api/games/rpg/save       requireUser
PUT    /api/games/rpg/save       requireUser
DELETE /api/games/rpg/save       requireUser
```

- `GET` 返回当前用户自己的存档或 `null`。
- `PUT` 写入/覆盖当前用户的唯一存档。
- `DELETE` 清空存档（开始新局/放弃）。
- 不能接受客户端传入 `userId`；必须从会话取。
- 校验 `gameId='rpg'`、状态 JSON 大小、stage/wave 范围、背包 ≤10、装备 ID 合法。
- 用 `revision` 做乐观并发；两个标签页同时保存时，旧 revision 返回冲突，不静默覆盖。

### 迁移

- 在 `server/db.js` 增加新迁移版本（当前为 26；新表用 27）。
- 不改 `pages` 表，不把存档塞进 pages。
- 部署后旧库自动建表。

## 3.5 游客与登录切换

- 游客状态只存在 React 内存，不写 localStorage。
- 游客点击“登录保存”跳转登录；登录后不自动合并游客进度。
- 登录后从头开始一局，或读取云端旧存档，由玩家选择。
- 不要静默把游客进度丢掉；至少提示一次。

## 3.6 本地缓存

可以缓存，但只能作为性能和断网提示：

```text
localStorage 可以缓存最后一份存档用于快速显示
但云端是唯一权威
读档时以 GET 结果为准
```

不建议在未登录时写“正式存档”到 localStorage，避免和之前模型数据混淆。

---

# 4. 公式区

## 4.1 位置

游戏卡片下方，固定区域，不在卡片内滚动。

标题：

```text
这一局是怎么算出来的
```

默认展开，允许折叠；不要默认藏起来。

## 4.2 必须写的公式

### 当前面板

```text
HP  = 职业基础HP × 修正 + Σ装备实例HP × 修正
DEF = 职业基础DEF × 修正 + Σ装备实例DEF × 修正
ATK = 职业基础ATK × 修正 + Σ装备实例ATK × 修正
SPD = 职业固定值
CRIT = Σ装备实例暴击
暴击率 = min(0.75, CRIT / (CRIT + 100))
```

### 伤害

```text
最大生命伤害 =
max(1, round(ATK × 伤害修正 × 100 / (100 + DEF × K)))
```

当前 K=1。

### 暴击

```text
暴击伤害 = max(1, round(基础伤害 × 1.5))
```

### 行动条

```text
AV = 10000 / SPD
每个单位独立 nextAt
AV 相同玩家优先
200 次行动上限
```

### 装备

```text
全套预算 = 300 × v品级倍率
装备实例四维 = max(1, round(基础 × (0.95～1.05)))
暴击基础为 0 时保持 0
```

### 掉落

```text
第 1/2 小结 60%
第 3 小结 100%
每小结最多 1 件
第 n 关掉 vn，第 7 关 v6
```

### 关卡

引用《当前数值 v2》的 `hpCoeff / atkCoeff / defCoeff` 表，不在公式区重复抄全表，只显示当前关卡和当前敌人实际值。

### 边界

```text
不含技能、能量、怪物暴击、装备 ±5% 以外的战斗随机浮动。
```

## 4.3 动态性

公式区不是静态说明：

- 当前 K 显示实际值。
- 当前装备/暴击率显示本局实际值。
- 当前关卡系数显示本关实际值。
- 改装备后公式区实时更新。
- 不要硬编码示例数字。

---

# 5. 页面与入口任务

## 5.1 策划工作台

文件：`src/views/PlanningWorkspace.tsx`

在现有卡片区新增：

```text
实现原型
```

点击进入：

```text
/planning/games/rpg
```

## 5.2 路由

```text
src/components/Shell.tsx
src/public/PublicApp.tsx
```

新增：

```ts
/planning/games/rpg
```

公开站游客可进入；保存接口要求登录。

## 5.3 页面

```text
src/views/RpgPrototype.tsx
src/styles/rpg-prototype.css
```

页面负责：

- 大卡片容器
- 状态切换
- 云存档读取/保存
- 游客提示
- 公式区

游戏引擎继续放：

```text
src/planning/rpg/
```

不要把游戏规则直接写进页面组件。

---

# 6. 验收

## 6.1 入口

```text
[ ] 策划工作台有「实现原型」卡片
[ ] 管理端点卡片进入 /planning/games/rpg
[ ] 公开站游客也能进入
[ ] 页面不是全屏游戏，而是页内大卡片
[ ] 卡片下方有公式区
```

## 6.2 卡片

```text
[ ] 卡片内可切换地图/战斗/掉落/背包/失败/通关
[ ] 切换不离开路由
[ ] 移动端不横向溢出
[ ] 战斗时卡片内可手动选目标
[ ] 200 行动计数可见
```

## 6.3 存档

```text
[ ] 游客可玩，刷新后进度丢失
[ ] 游客顶部明确显示“不保存”
[ ] 登录用户 GET/PUT 自己的存档
[ ] 同一账号换浏览器可继续
[ ] 一个用户只有一个当前存档
[ ] 新局覆盖前二次确认
[ ] 两个标签页同时写，旧 revision 冲突
[ ] 刷新战斗恢复到小结开始
[ ] 不把半场战斗存进去
```

## 6.4 公式区

```text
[ ] 默认展开
[ ] 显示当前实际 K / 暴击率 / 装备
[ ] 包含伤害、暴击、AV、装备、掉落、200 行动
[ ] 换装后实时更新
[ ] 不重复抄写 162 件装备表
```

---

# 7. 代码改动清单

```text
server/db.js
  + game_saves 表
  + 迁移版本 27
  + getGameSave / upsertGameSave / deleteGameSave

server/index.js
  + GET/PUT/DELETE /api/games/rpg/save
  + requireUser
  + 校验 + revision 冲突

src/types.ts
  + GameSave / GameSaveResponse

src/api.ts
  + getGameSave / saveGame / deleteGameSave

src/views/PlanningWorkspace.tsx
  + 「实现原型」卡片

src/components/Shell.tsx
  + /planning/games/rpg

src/public/PublicApp.tsx
  + /planning/games/rpg

src/views/RpgPrototype.tsx
  + 大卡片窗口
  + 游客/登录状态
  + 公式区

src/styles/rpg-prototype.css
```

---

# 8. 非目标

- 不做全屏独立游戏页
- 不做弹窗式游戏
- 不做多存档槽
- 不做游客本地正式存档
- 不做账号间共享存档
- 不把存档塞进 pages.blocks
- 不把公式区放进战斗卡片内部滚动区

---

# 9. 仍需确认

1. 卡片标题是否确定用「实现原型」？
2. 游戏正式名称（当前工作名「RPG 远征」）？
3. 目标时长是否接受 20–35 分钟？

---

# 10. 一句话给 Grok

> **入口是策划工作台的「实现原型」卡片，游戏在页内大卡片里；数值以当前数值 v2 为准；登录用户一份云存档，游客只试玩；卡片下方固定解释这一局是怎么算出来的。**
