# 大千 · 宣纸视觉

2026-11-28 起，默认视觉从 Forge 暗色切换为「大千 / 宣纸」。

## 关键词

- 宣纸底：米白、暖灰、细微纸纹
- 墨色正文，朱砂 `#a93226` 只做强调
- 标题用宋体/衬线，界面文字用无衬线
- 低圆角、细线、印章式 logo
- 不靠渐变、发光和大面积纯黑制造层次

## 默认值

```text
theme.preset = paper
theme.accent = #a93226
theme.radius = 4
```

其他主题仍保留：锻造台、深海终端、余烬。

## 布局

- 后台一级导航在顶部
- 左侧保留模块树、搜索、新建模块
- 登录页：矢量开场 → 滚筒上拉 → 居中登录
- 公开页：吸顶模块导航、悬停菜单、横向近期修改、聊天/好友独立区

## 文案编辑

设置 → 个人空间 → 登录页与公开页文案：

- `loginKicker`
- `loginTitle`
- `loginDescription`
- `publicTitle`
- `publicDescription`

保存后立即应用，不需要改代码。

## 品牌

- 中文名：大千
- 英文暂名：ENORMOUS MILLION
- logo：朱砂方印，白色横竖构成「千」
- favicon / PWA 图标使用同一方印

## 迁移

数据库 v19：

- 旧 Forge 默认主题（橙 accent）迁移为宣纸
- 旧站点名 `DEVFORGE` / `GameForge` 迁移为 `大千`
- 旧默认模块强调色迁移为朱砂
- 种子页「欢迎来到 DEVFORGE」迁移为「欢迎来到大千」
