# DSH Cockpit

The cockpit upgrade for DeepSeek Harness: session navigation, input-box enhancements, sidebar, theme, search and auto-resume — one plugin, ready out of the box.

**English** | [中文](#中文)

---

## Overview

![Cockpit settings overview](packages/dsh-cockpit-suite/docs/images/settings.png)

*Settings → Cockpit: grouped by feature on the left*

DSH Cockpit bundles the whole cockpit upgrade into a single plugin. Install it once and every feature — navigation, input box, sidebar, theme, search, auto-resume — is there, with compatible versions pinned together. No piecemeal installs, no version drift.

**Built-in companions**: `dsh-image-lightbox-plus` (image lightbox) and `dsh-markdown-fence` (render markdown as rich text) are bundled and installed automatically — no extra setup needed.

## At a glance

| Area | What you get |
| --- | --- |
| Navigation & tabs | Title-bar workspace/session switcher, browser-like tabs, session background colors, message jump arrows, side-by-side sessions |
| Task capsule & input box | Todo capsule, queue vault, image draft retention, input border & material, hide official model groups |
| Sidebar rail | Rail cleanup, collapsed hover quick-switch, narrow rail |
| Theme & wallpapers | 8 color themes, 8 brand kits, 6 pixel / 3 dot-grid / 6 gradient / uploaded wallpapers, textures, glow, material library |
| Search & quotes | In-session search, Ctrl+H workspace search, double-Shift file search, selection quotes |
| Auto-resume | Restart / rate-limit / abnormal-end recovery with configurable windows |
| Built-in companions | Image Lightbox+ and Markdown rich-text fences, installed automatically |
| Plugin gallery | One-click install for more plugins from Settings → Cockpit → More plugins |

**What's new**
- **Plugin gallery** — browse and add more plugins in one place from Settings → Cockpit → More plugins.
- **Image position markers** — images added in the composer are auto-numbered as `[图片N]` in the message text; deleting one renumbers the rest.

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

## Features

### Navigation & tabs

Workspace and session switching move onto the session title bar; multiple sessions can be opened as browser-like tabs.

**Three navigation modes**

Title-bar navigation (folder icon switches workspace, trailing "…" switches session):

![Title-bar navigation - switch workspace dropdown](packages/dsh-cockpit-suite/docs/images/nav-titlebar-workspace.png)

![Title-bar navigation - switch session dropdown](packages/dsh-cockpit-suite/docs/images/nav-titlebar-session.png)

Sidebar navigation (hover to expand the sidebar; keeps an icon rail when collapsed):

![Sidebar navigation](packages/dsh-cockpit-suite/docs/images/nav-sidebar.png)

Tab navigation (sessions arranged like browser tabs):

![Tab navigation](packages/dsh-cockpit-suite/docs/images/nav-tabs.png)

**Session background colors** (give different sessions different background colors to tell them apart at a glance):

![Session background color settings](packages/dsh-cockpit-suite/docs/images/session-colors.png)

> All of the above are demo sessions showing only the layout; the title bar can switch workspace/session directly.

- **Title-bar navigation**: folder icon left of the session name switches workspaces, trailing "…" switches sessions — no more dragging the sidebar back and forth.
- **Tabs**: multiple sessions as side-by-side tabs; drag to reorder, double-click/right-click to operate.
- **Session background colors and content alignment**: give each session a different background color; the message column can be centered or left-aligned filling the width.
- **Message jump arrows + history**: a pair of arrows above the input box step through the messages you sent; also lists all history messages of the session to put back into the input box with one click.
- **Side-by-side sessions** (main session + up to two on the right): drag a session to the right to open a column, widths auto-balance, and the layout survives refresh/restart.

![Two sessions side by side](packages/dsh-cockpit-suite/docs/images/overview-2.png)

![Three sessions on one screen](packages/dsh-cockpit-suite/docs/images/overview-3.png)

### Task capsule & input box

Task capsule, queue vault, image draft retention, input-box materials, and hiding the official models.

- Official todos get lost above the input box — collected into a task capsule.
- Queued messages vanish when the app restarts — persisted and restorable per conversation.
- Unsent images and files disappear when switching sessions or refreshing — drafts are kept.
- The input box looks plain — adjustable border and material.
- The official DeepSeek model groups clutter the picker — hide them with two switches.

![Task capsule: collect official todos above the input box, collapsible](packages/dsh-cockpit-suite/docs/images/task-capsule.png)

*Task capsule: collect official todos above the input box, collapsible*

![Input-box border and material settings](packages/dsh-cockpit-suite/docs/images/bottom-input.png)

*Input-box border and material settings*

![Queue vault and session queue settings](packages/dsh-cockpit-suite/docs/images/session-queue.png)

*Queue vault and session queue settings*

**Draft retention** (Settings → Cockpit → Input box → *Keep image drafts*): images and files you added but haven't sent stay when you switch sessions or refresh — no re-upload. If an unsent image breaks after a restart, *Repair image drafts after restart* re-stages it automatically.

**Hide official models** (Settings → Cockpit → Session boost → Models): two switches hide the *DeepSeek Account* and *DeepSeek API* model groups from the picker and the settings Models page, leaving only your own models.

![Hide the two official model groups in Settings → Cockpit → Models](packages/dsh-cockpit-suite/docs/images/models.png)

*Hide the two official model groups (DeepSeek Account / DeepSeek API)*

**Queue vault** (Settings → Cockpit → Session queue → *Queue persistence*): keeps a per-conversation snapshot of queued messages — fixing the official queue dropping messages on restart. After a restart a "N queued messages can be restored" hint appears above the input box.
- **Restore panel**: put back / delete / preview images / expand each message, or restore all.
- **Per-message buttons** (left → right): shield (protected mark), fork into a new session, run now (▶), pull back (↺) into the input box, drag handle to reorder. Host buttons stay as-is.

### Sidebar rail

Sidebar rail cleanup, collapsed hover popover and narrow rail mode.

- After the sidebar collapses, leftover blank space wastes room — rail cleanup.
- Switching sessions requires expanding the sidebar again — hover quick-switch popover.
- The collapsed sidebar is still too wide — a narrower icon rail.

![Left panel: toolbar, navigation and rail settings](packages/dsh-cockpit-suite/docs/images/left-panel.png)

*Left panel: toolbar, navigation and rail settings*

![Right panel: expand mode and panel settings](packages/dsh-cockpit-suite/docs/images/right-panel.png)

*Right panel: expand mode and panel settings*

### Theme, wallpapers & textures

Theme colors, preset themes, wallpapers, textures, effects and scrollbars.

#### Personal uploaded wallpapers (static images; preview instantly after upload)

![Personal wallpapers: Countryside, London Landmarks](packages/dsh-cockpit-suite/docs/images/personal-1.webp)
*Countryside · London Landmarks*

![Personal wallpapers: Old Village, Looking up at the sky](packages/dsh-cockpit-suite/docs/images/personal-2.webp)
*Old Village · Looking up at the sky*

![Personal wallpapers: Mountain forest, City night](packages/dsh-cockpit-suite/docs/images/personal-3.webp)
*Mountain forest · City night*

![Personal wallpapers: Boat in the woods, Looking up at a giant tree](packages/dsh-cockpit-suite/docs/images/personal-4.webp)
*Boat in the woods · Looking up at a giant tree*

![Personal wallpapers: Western Sichuan peaks, Grazing in the woods](packages/dsh-cockpit-suite/docs/images/personal-5.webp)
*Western Sichuan peaks · Grazing in the woods*

> These show the real UI with the wallpaper applied (including the text contrast guard). Dynamic wallpapers (video / GIF) and custom images are uploaded locally — there are no built-in presets; after uploading they preview instantly in Wallpaper settings.

#### Pixel wallpapers (6, one light and one dark base each)

![Pixel wallpapers: Pines in Mist, Starfall (light / dark)](packages/dsh-cockpit-suite/docs/images/pixel-1.webp)
*Pines in Mist · Starfall (light / dark)*

![Pixel wallpapers: Violet Ridges, Amber Dunes (light / dark)](packages/dsh-cockpit-suite/docs/images/pixel-2.webp)
*Violet Ridges · Amber Dunes (light / dark)*

![Pixel wallpapers: Tundra Fireflies, Deep Tide (light / dark)](packages/dsh-cockpit-suite/docs/images/pixel-3.webp)
*Tundra Fireflies · Deep Tide (light / dark)*

#### Dot-grid wallpapers (3, spacing / density adjustable)

![Dot-grid wallpapers: Charcoal, Mist, Accent](packages/dsh-cockpit-suite/docs/images/dot-grid.webp)
*Charcoal · Mist · Accent*

#### Gradient wallpapers (6, one light and one dark each)

![Gradient wallpapers - light](packages/dsh-cockpit-suite/docs/images/gradient-light.webp)
*Light: Aurora · Sunset · Ocean · Forest · Midnight · Peach*

![Gradient wallpapers - dark](packages/dsh-cockpit-suite/docs/images/gradient-dark.webp)
*Dark: Aurora · Sunset · Ocean · Forest · Midnight · Peach*

#### Brand kits (8, palette + signature background; one light and one dark each)

![Brand kits: Ubuntu, Arch (light / dark)](packages/dsh-cockpit-suite/docs/images/brand-kits-1.webp)
*Ubuntu · Arch (light / dark)*

![Brand kits: Debian, Fedora (light / dark)](packages/dsh-cockpit-suite/docs/images/brand-kits-2.webp)
*Debian · Fedora (light / dark)*

![Brand kits: Mint, openSUSE (light / dark)](packages/dsh-cockpit-suite/docs/images/brand-kits-3.webp)
*Mint · openSUSE (light / dark)*

![Brand kits: Manjaro, KDE Plasma (light / dark)](packages/dsh-cockpit-suite/docs/images/brand-kits-4.webp)
*Manjaro · KDE Plasma (light / dark)*

#### Color themes (8)

![Color themes: Purple, Official blue, Cyan, Teal](packages/dsh-cockpit-suite/docs/images/color-themes-1.webp)
*Purple · Official blue · Cyan · Teal*

![Color themes: Amber, Red, Rose, Pink](packages/dsh-cockpit-suite/docs/images/color-themes-2.webp)
*Amber · Red · Rose · Pink*

- Theme colors and preset themes
- Wallpapers: static images, video, gradients
- Textures: grain, paper, fine sand, grid, brushed, dot-grid
- Effects: glow, dot-grid; ink underlay
- Material library: bubbles, avatars, borders

### Search & quotes

In-session search, workspace content search, file-name search and snippet quotes.

- Finding an earlier message means scrolling forever — in-session search highlights and jumps to matches.
- Content is scattered across many sessions — Ctrl+H searches the whole workspace with right-panel preview.
- You cannot find a file by name quickly — double-tap Shift to search file names, and selection quotes preview too.

![Workspace content search and in-session search settings](packages/dsh-cockpit-suite/docs/images/search.png)

*Workspace content search and in-session search settings*

![Search quotes and selection quotes settings](packages/dsh-cockpit-suite/docs/images/quotes.png)

*Search quotes and selection quotes settings*

### Auto-resume

Automatically resume sessions after interruption.

- **Auto-resume after restart** — after DSH restarts, any session that was still running resumes on its own, inside a short recovery window and up to a fixed number of sessions per boot (defaults: 15-minute window, up to 8 sessions), so a crash loop can't relaunch everything at once.
- **Auto-resume after rate limit** — when a run is cut off by the provider's rate limit or quota, it waits and retries automatically, up to a limit (defaults: 3 attempts, 15-minute wait). Only sends a "continue" message; does not replay queued messages.
- **Auto-resume after abnormal end** — when a run ends abnormally (error, crash, unexpected interruption), it sends a "continue" message. Also does not replay the queue.
- **Configurable retries and windows** — every threshold above is adjustable in the Session protection panel.

![Session protection and auto-resume settings](packages/dsh-cockpit-suite/docs/images/session-protection-en.png)

*Session protection and auto-resume settings*

## Settings

Settings → Cockpit; grouped by feature on the left. Toggles apply instantly.

## Compatibility

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- Platform: Web

## Development

```bash
pnpm install
pnpm build
```

## License

This project is released under **MIT + Commons Clause**: you are free to use, modify and distribute it, including internal company use; but you **may not resell** this software or its modified versions, nor offer it as a paid product or service.

For a resale license or business cooperation, contact the author at hellocta@foxmail.com. See [LICENSE](./LICENSE).

---

## 中文

[English](#dsh-cockpit) | **中文**

### 概览

![Cockpit 设置总览](packages/dsh-cockpit-suite/docs/images/settings-zh.png)

*Settings → Cockpit：左侧按功能分组*

DSH Cockpit 把整套驾驶舱增强打包成一个插件。装一次，导航、输入框、侧栏、主题、搜索、自动继续全都有，版本相容、开箱即用——不用逐个安装，也不会版本不齐。

**内置配套插件**：`dsh-image-lightbox-plus`（图片灯箱）、`dsh-markdown-fence`（把 markdown 渲染成富文本）随套件自动安装，开箱即用，无需额外操作。

### 功能一览

| 模块 | 包含功能 |
| --- | --- |
| 导航与标签页 | 标题栏工作区/会话切换、浏览器式多标签、会话底色、消息跳转箭头、并排会话 |
| 任务胶囊与输入框 | 待办胶囊、队列保险箱、图片草稿保留、输入框材质与边框、隐藏官方模型组 |
| 侧栏清轨 | 收起清轨、悬浮快切、窄轨模式 |
| 主题与壁纸 | 8 套主题配色、8 套品牌套装、6 像素 / 3 点阵 / 6 渐变 / 个人上传壁纸、质感、发光、材质库 |
| 搜索与引用 | 会话内搜索、Ctrl+H 工作区搜索、双击 Shift 文件名搜索、划词引用 |
| 自动继续 | 重启 / 限流 / 异常三种自动继续，窗口与次数可调 |
| 内置配套插件 | 图片灯箱、Markdown 富文本围栏，随套件自动安装 |
| 插件画廊 | 设置 → Cockpit → 更多插件，一键安装更多插件 |

**新增功能**
- **插件画廊** —— 在「设置 → Cockpit → 更多插件」里一屏浏览并添加更多插件。
- **图片位置标记** —— 在输入框添加图片后，正文自动按顺序标 `[图片N]`，删掉一张其余顺延重编号。

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

### 功能

#### 导航与标签页

工作区和会话的切换直接搬到会话标题栏上，多会话可以像浏览器一样开标签。

**三种导航模式**

标题栏导航（文件夹图标切工作区、尾部「…」切会话）：

![标题栏导航 - 切换工作区下拉](packages/dsh-cockpit-suite/docs/images/nav-titlebar-workspace.png)

![标题栏导航 - 切换会话下拉](packages/dsh-cockpit-suite/docs/images/nav-titlebar-session.png)

侧栏导航（悬停侧栏展开、收起后留图标轨道）：

![侧栏导航](packages/dsh-cockpit-suite/docs/images/nav-sidebar.png)

标签页导航（会话像浏览器标签一样排列）：

![标签页导航](packages/dsh-cockpit-suite/docs/images/nav-tabs.png)

**会话底色**（给不同会话上不同底色，一眼区分）：

![会话底色设置](packages/dsh-cockpit-suite/docs/images/session-colors-zh.png)

> 以上均为演示会话，只展示布局；标题栏可直接切换工作区 / 会话。

- **标题栏导航**：会话名左侧的文件夹图标切换工作区，尾部「…」切换会话，不再来回拉侧栏。
- **标签页**：多个会话并排成标签，可拖动排序、双击/右键操作。
- **会话底色与内容对齐**：给不同会话上不同的底色做区分；消息列可居中或贴左铺满。
- **消息跳转箭头 + 历史消息**：输入框上方一对箭头逐条跳到自己发过的消息，还能列出本会话全部历史消息一键放回输入框。
- **并排会话**（主会话 + 最多右侧两个）：把会话拖到右侧即开一列，列宽自动均分，刷新 / 重启后仍保留。

![两个会话并排](packages/dsh-cockpit-suite/docs/images/overview-2.png)

![三个会话同屏](packages/dsh-cockpit-suite/docs/images/overview-3.png)

#### 任务胶囊与输入框

任务胶囊、队列保险箱、图片草稿保留、输入框材质与官方模型隐藏。

- 官方待办散落在输入框上方、容易丢——收进任务胶囊。
- 排队的消息一重启就没了——按会话持久化、可一键放回。
- 未发送的图片和文件切会话或刷新就没了——保留草稿。
- 输入框样式单一——可调边框与材质。
- 官方 DeepSeek 模型组挤占选择器——两个开关一键隐藏。

![任务胶囊：把官方 todo 收进输入框上方，可展开收起](packages/dsh-cockpit-suite/docs/images/task-capsule.png)

*任务胶囊：把官方 todo 收进输入框上方，可展开收起*

![输入框边框与材质设置](packages/dsh-cockpit-suite/docs/images/bottom-input-zh.png)

*输入框边框与材质设置*

![队列保险箱与会话队列设置](packages/dsh-cockpit-suite/docs/images/session-queue-zh.png)

*队列保险箱与会话队列设置*

**保留输入框草稿**（设置 → Cockpit → 输入框设定 → *保留输入框图片草稿*）：输入框里还没发送的图片和文件，切到别的会话再切回来、或刷新页面后仍然在，不用重新上传。若应用中断重启后没发出的图片坏了，*中断重启后修复图片草稿* 会自动重新准备。

**隐藏官方模型**（设置 → Cockpit → 会话增强 → 模型设定）：两个开关把「DeepSeek Account」和「DeepSeek API」两组模型从模型选择器和设置页 Models 隐藏，只留你自己的模型。

![在设置 → Cockpit → 模型设定 中隐藏官方两个模型](packages/dsh-cockpit-suite/docs/images/models-zh.png)

*隐藏官方两个模型组（DeepSeek Account / DeepSeek API）*

**队列保险箱**（设置 → Cockpit → 会话队列 → *队列持久化*）按会话保存排队消息快照，解决官方消息队列重启即丢失的问题。重启后输入框上方出现「N 条排队消息可放回」提醒。
- **放回面板**：逐条 放回 / 删除 / 查看图片 / 展开全文，或全部放回。
- **每条消息按钮**（左 → 右）：盾牌（已保护标记）、分叉到新会话、立即运行(▶)、取回(↺) 到输入框、拖动把手调整顺序。宿主原生按钮保持原样。

#### 侧栏清轨

侧栏清轨、收起态悬浮浮层与窄轨模式。

- 侧栏收起后残留空白、占地方——清轨。
- 切换会话还得重新展开侧栏——悬浮快切浮层。
- 收起后仍然偏宽——更窄的图标轨。

![左侧栏：工具栏、导航与轨道设置](packages/dsh-cockpit-suite/docs/images/left-panel-zh.png)

*左侧栏：工具栏、导航与轨道设置*

![右侧栏：展开方式与面板设置](packages/dsh-cockpit-suite/docs/images/right-panel-zh.png)

*右侧栏：展开方式与面板设置*

#### 主题、壁纸与质感

主题色、预设主题、壁纸、质感、特效与滚动条。

##### 个人上传壁纸（静态图片，上传后即时预览）

![个人壁纸：乡野场景、伦敦地标](packages/dsh-cockpit-suite/docs/images/personal-1.webp)
*乡野场景 · 伦敦地标*

![个人壁纸：古村落、晴空仰视](packages/dsh-cockpit-suite/docs/images/personal-2.webp)
*古村落 · 晴空仰视*

![个人壁纸：山林、城市夜景](packages/dsh-cockpit-suite/docs/images/personal-3.webp)
*山林 · 城市夜景*

![个人壁纸：小船森林、大树仰拍](packages/dsh-cockpit-suite/docs/images/personal-4.webp)
*小船森林 · 大树仰拍*

![个人壁纸：川西山峰、林间放牧](packages/dsh-cockpit-suite/docs/images/personal-5.webp)
*川西山峰 · 林间放牧*

> 以上为壁纸应用后的实际界面效果（含文字对比度守卫）。动态壁纸（视频 / GIF）与自定义图片为用户本地上传，无内置预设图；上传后即时预览。

##### 像素壁纸（6 种，深 / 浅色各一套底图）

![像素壁纸：松林迷雾、靛蓝星落（浅 / 深）](packages/dsh-cockpit-suite/docs/images/pixel-1.webp)
*松林迷雾 · 靛蓝星落（浅 / 深）*

![像素壁纸：紫罗兰山脊、琥珀沙丘（浅 / 深）](packages/dsh-cockpit-suite/docs/images/pixel-2.webp)
*紫罗兰山脊 · 琥珀沙丘（浅 / 深）*

![像素壁纸：苔原萤火、深海潮汐（浅 / 深）](packages/dsh-cockpit-suite/docs/images/pixel-3.webp)
*苔原萤火 · 深海潮汐（浅 / 深）*

##### 点阵壁纸（3 种，间距 / 浓度可调）

![点阵壁纸：点阵·炭黑、点阵·雾白、点阵·主题色](packages/dsh-cockpit-suite/docs/images/dot-grid.webp)
*点阵·炭黑 · 点阵·雾白 · 点阵·主题色*

##### 渐变壁纸（6 种，深 / 浅色各一套）

![渐变壁纸 - 浅色](packages/dsh-cockpit-suite/docs/images/gradient-light.webp)
*浅色：极光 · 日落 · 海洋 · 森林 · 午夜 · 蜜桃*

![渐变壁纸 - 深色](packages/dsh-cockpit-suite/docs/images/gradient-dark.webp)
*深色：极光 · 日落 · 海洋 · 森林 · 午夜 · 蜜桃*

##### 品牌套装（8 种，配色 + 标志性底色联动，深 / 浅色各一套）

![品牌套装：Ubuntu、Arch（浅 / 深）](packages/dsh-cockpit-suite/docs/images/brand-kits-1.webp)
*Ubuntu · Arch（浅 / 深）*

![品牌套装：Debian、Fedora（浅 / 深）](packages/dsh-cockpit-suite/docs/images/brand-kits-2.webp)
*Debian · Fedora（浅 / 深）*

![品牌套装：Mint、openSUSE（浅 / 深）](packages/dsh-cockpit-suite/docs/images/brand-kits-3.webp)
*Mint · openSUSE（浅 / 深）*

![品牌套装：Manjaro、KDE Plasma（浅 / 深）](packages/dsh-cockpit-suite/docs/images/brand-kits-4.webp)
*Manjaro · KDE Plasma（浅 / 深）*

##### 主题配色（8 种）

![主题配色：紫色、官方蓝、青色、青绿](packages/dsh-cockpit-suite/docs/images/color-themes-1.webp)
*紫色 · 官方蓝 · 青色 · 青绿*

![主题配色：琥珀橙、红色、玫红、粉色](packages/dsh-cockpit-suite/docs/images/color-themes-2.webp)
*琥珀橙 · 红色 · 玫红 · 粉色*

- 主题色与预设主题
- 壁纸：静态图片、视频、渐变
- 质感：颗粒、纸张、细沙、方格、拉丝、点阵
- 特效：发光、点阵；底衬墨色
- 材质库：气泡、头像、边框

#### 搜索与引用

会话内搜索、工作区内容搜索、文件名搜索与划选引用。

- 找往期消息要一直翻——会话内搜索高亮并跳转。
- 内容散落在很多会话里——Ctrl+H 全工作区搜索、右栏预览。
- 想按文件名找却很难——双击 Shift 搜索文件名，划选还能预览引用。

![工作区内容搜索与会话内搜索设置](packages/dsh-cockpit-suite/docs/images/search-zh.png)

*工作区内容搜索与会话内搜索设置*

![搜索引用与划选引用设置](packages/dsh-cockpit-suite/docs/images/quotes-zh.png)

*搜索引用与划选引用设置*

#### 自动继续

会话中断后自动继续。

- **重启自动继续** — DSH 重启后，之前仍在运行的会话会自动接着跑。只在启动后的恢复窗口内、且每次启动最多恢复固定数量（默认：恢复窗口 15 分钟、单次启动最多 8 个会话），避免崩溃循环时一次性拉起太多。
- **限流自动继续** — 运行被服务商限流/额度中断时，自动等待并重试，最多若干次（默认：尝试 3 次、等待 15 分钟）。只补发一条「继续」消息，不重放排队消息。
- **异常自动继续** — 运行异常结束（报错、崩溃、意外中断）时补发「继续」消息，让它接着完成；同样不重放队列。
- **可配置重试次数与时间窗口** — 以上阈值均可在「会话保护」面板调整。

![会话保护与自动继续设置](packages/dsh-cockpit-suite/docs/images/session-protection-zh.png)

*会话保护与自动继续设置*

### 设置

设置 → Cockpit，左侧按功能分组，开关即时生效。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 开发

```bash
pnpm install
pnpm build
```

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。详见 [LICENSE](./LICENSE)。
