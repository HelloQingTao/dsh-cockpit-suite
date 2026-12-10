# DSH Cockpit Composer

Task capsule, queue vault, image draft retention, input-box materials, and hiding the official models.

**English** | [中文](#中文)

**What it solves:**
- Official todos get lost above the input box — collect them into a task capsule.
- Queued messages vanish when the app restarts — persist and restore the queue.
- Unsent images and files disappear when switching sessions or refreshing — keep drafts.
- The input box looks plain and is hard to tell apart — adjustable border and material.
- The official DeepSeek model groups clutter the picker — hide them with two switches.

## Feature preview

![Task capsule: collect official todos above the input box, collapsible](docs/images/task-capsule.png)

*Task capsule: collect official todos above the input box, collapsible*

![Input-box border and material settings](docs/images/bottom-input.png)

*Input-box border and material settings*

![Queue vault and session queue settings](docs/images/session-queue.png)

*Queue vault and session queue settings*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-composer
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

## Features

- Task capsule: collect official todos above the input box, expand/collapse
- Queue vault: fixes the official queue losing queued messages on restart — persisted per conversation and restorable (see below)
- Draft retention: unsent **images and files** survive switching sessions or refreshing the page (no re-upload), and are re-staged if an image breaks after a restart (see below)
- Input-box border and material
- Hide the official models: two switches hide the *DeepSeek Account* and *DeepSeek API* model groups from the picker and the settings Models page (see below)

## Draft retention

**Keep image drafts in the composer** (Settings → Cockpit → Input box → *Keep image drafts*): images and files you added but haven't sent stay when you switch to another session and back, or refresh the page — no re-upload. If an unsent image breaks after an app restart, **Repair image drafts after restart** re-stages it automatically so sending still works instead of complaining the image wasn't uploaded.

## Hide official models

Under **Settings → Cockpit → Session boost → Models** there are two switches (they take effect in the model picker too):

- **Hide DeepSeek Account models** — hides the *DeepSeek Account* group (account-login DeepSeek-V4.1-Flash / V4-Pro).
- **Hide DeepSeek API models** — hides the *DeepSeek* group (API-key DeepSeek-V4.1-Flash / V4-Pro).

Both act on the model picker and the settings Models page, leaving only your own models.

![Hide the two official model groups in Settings → Cockpit → Models](docs/images/models.png)

*Hide the two official model groups (DeepSeek Account / DeepSeek API)*

## Queue vault

**Queue persistence** (Settings → Cockpit → Session queue → *Queue persistence*) keeps a per-conversation snapshot of queued messages — fixing the official queue dropping your queued messages on restart. After a restart, a **"N queued messages can be restored"** hint appears above the input box — click it to restore.

- **Restore panel**: put back / delete / preview images / expand each message, or **Restore all**. When the queue is empty it asks once first, because the first restored message starts running immediately.
- **Per-message buttons** (left → right):
  - Shield — a status mark meaning "this message is protected" (not clickable).
  - Fork — fork this queued message into a new session (optionally open it side by side).
  - Run now (▶) — start this queued message right away when idle (use ↑ to steer while running).
  - Pull back (↺) — move the text and images back into the input box and remove it from the queue, to edit and resend.
  - Drag handle — reorder the queue. Host buttons (e.g. delete) stay as-is.

## Settings

Settings → Cockpit → **Input box** (task capsule, queue persistence, draft retention, input-box border/material, image position markers).
Queue buttons: **Session queue** → Pull back to edit / Run now / Auto-send first on stop / Open fork side by side.

## Compatibility

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- Platform: Web

## License

This project is released under **MIT + Commons Clause**: you are free to use, modify and distribute it, including internal company use;
but you **may not resell** this software or its modified versions, nor offer it as a paid product or service.

For a resale license or business cooperation, contact the author at hellocta@foxmail.com.
See [LICENSE](./LICENSE).

## 中文

[English](#dsh-cockpit-composer) | **中文**

任务胶囊、队列保险箱、图片草稿保留、输入框材质与官方模型隐藏。

**解决什么：**
- 官方待办散落在输入框上方、容易丢——收进任务胶囊。
- 排队的消息一重启就没了——持久化并恢复队列。
- 未发送的图片和文件切会话或刷新就没了——保留草稿。
- 输入框样式单一、难以区分——可调边框与材质。
- 官方 DeepSeek 模型组挤占选择器——两个开关一键隐藏。

### 功能预览

![任务胶囊：把官方 todo 收进输入框上方，可展开收起](docs/images/task-capsule.png)

*任务胶囊：把官方 todo 收进输入框上方，可展开收起*

![输入框边框与材质设置](docs/images/bottom-input-zh.png)

*输入框边框与材质设置*

![队列保险箱与会话队列设置](docs/images/session-queue-zh.png)

*队列保险箱与会话队列设置*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-composer
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### 功能

- 任务胶囊：把官方 todo 收进输入框上方，可展开/收起
- 队列保险箱：解决官方消息队列重启即丢失的问题——按会话持久化、可一键放回（详见下方）
- 草稿保留：没发送的**图片和文件**切换会话、刷新页面都不丢（不用重传），中断重启后还能自动修复（详见下方）
- 输入框边框与材质
- 隐藏官方模型：两个开关，把「DeepSeek Account」和「DeepSeek API」两组模型从模型选择器和设置页 Models 隐藏（详见下方）

### 草稿保留

**保留输入框图片草稿**（设置 → Cockpit → 输入框设定 → *保留输入框图片草稿*）：输入框里还没发送的图片和文件，切到别的会话再切回来、或刷新页面后仍然在，不用重新上传。若应用中断重启后没发出的图片坏了，**中断重启后修复图片草稿** 会自动重新准备，发送不再提示「图片没有上传」。

### 模型隐藏

在 **设置 → Cockpit → 会话增强 → 模型设定** 里有两个开关（模型选择器里也随之生效）：

- **隐藏官方账号模型** — 隐藏「DeepSeek Account」卡片（官方账号的 DeepSeek-V4.1-Flash / V4-Pro）。
- **隐藏 API 模型** — 隐藏「DeepSeek」卡片（API key 的 DeepSeek-V4.1-Flash / V4-Pro）。

两者都同时作用于模型选择器和设置页 Models，只留你自己的模型。

![在设置 → Cockpit → 模型设定 中隐藏官方两个模型](docs/images/models-zh.png)

*隐藏官方两个模型组（DeepSeek Account / DeepSeek API）*

### 队列保险箱

**队列持久化**（设置 → Cockpit → 会话队列 → *队列持久化*）按会话保存排队消息快照，解决了之前官方消息队列在重启后丢失的问题。重启后输入框上方会出现 **「N 条排队消息可放回」** 提醒，点它即可放回。

- **放回面板**：逐条 放回 / 删除 / 查看图片 / 展开全文，或 **全部放回**。队列为空时会先确认一次，因为第一条放回后立即开始运行。
- **每条消息按钮**（左 → 右）：
  - 盾牌 — 状态标记「此消息已被保护」（不可点）。
  - 分叉 — 把这条排队消息分叉到新会话（可选自动并排）。
  - 立即运行(▶) — 空闲时立刻开始跑（运行中用 ↑ 插话）。
  - 取回(↺) — 把文字和图片取回输入框并从队列删除，方便改完重发。
  - 拖动把手 — 调整队列顺序。宿主原生按钮（如删除）保持原样。

### 设置

设置 → Cockpit → **输入框**（任务胶囊、队列持久化、草稿保留、输入框边框/材质、图片位置标记）。
队列按钮：**会话队列** → 取回重编辑 / 立即运行 / 停止后自动发第一条 / 分叉后自动并排。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
