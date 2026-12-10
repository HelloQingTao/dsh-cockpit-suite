# DSH Cockpit Nav

Title-bar navigation, tabs, background-color alignment and message jumping — the navigation enhancement of the Cockpit suite.
After installing it, workspace and session switching move onto the session title bar, and multiple sessions can be opened as browser-like tabs.

**English** | [中文](#中文)

**Three navigation modes**

Title-bar navigation (folder icon switches workspace, trailing “…” switches session):

![Title-bar navigation - switch workspace dropdown](docs/images/nav-titlebar-workspace.png)

![Title-bar navigation - switch session dropdown](docs/images/nav-titlebar-session.png)

Sidebar navigation (hover to expand the sidebar; keeps an icon rail when collapsed):

![Sidebar navigation](docs/images/nav-sidebar.png)

Tab navigation (sessions arranged like browser tabs):

![Tab navigation](docs/images/nav-tabs.png)

**Session background colors** (give different sessions different background colors to tell them apart at a glance):

![Session background color settings](docs/images/session-colors.png)

> All of the above are demo sessions showing only the layout; the title bar can switch workspace/session directly.

**What it solves:**
- Switching sessions or workspaces means dragging the sidebar back and forth — switch right from the title bar.
- Comparing several sessions means non-stop clicking — open them as side-by-side tabs.
- Every session looks identical and is hard to tell apart — give each a background color and align the message column.
- Getting back to an earlier message means long scrolling or retyping — jump arrows step through your sent messages and refill one with a click.

## Features

- **Title-bar navigation**: the folder icon left of the session name switches workspaces, the trailing “…” switches sessions — no more dragging the sidebar back and forth.
- **Tabs**: multiple sessions as side-by-side tabs; drag to reorder, double-click/right-click to operate.
- **Session background colors and content alignment**: give each session a different background color; the message column can be centered or left-aligned filling the width.
- **Message jump arrows + history**: a pair of arrows above the input box step through the messages you sent; also lists all history messages of the session to put back into the input box with one click.

## Settings

Settings → Cockpit → **Sessions & navigation**, toggles apply instantly:

![Navigation settings](docs/images/settings.png)

| Toggle | Purpose |
| --- | --- |
| Title-bar navigation | Quick workspace/session switch entries on the title bar |
| Auto-expand title-bar nav on hover | Hover to auto-expand the dropdown, collapse on leave with delay; click to pin |
| Session navigation arrows | Jump to the previous/next message you sent, above the input box |
| History messages button | List all messages you sent in this session; click one to put it back into the input box |
| Session content alignment | Center the message column and input box, or left-align and fill the right side |

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-nav
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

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

[English](#dsh-cockpit-nav) | **中文**

标题栏导航、标签页、底色对齐与消息跳转——驾驶舱套件的导航增强包。
装它之后，工作区和会话的切换直接搬到会话标题栏上，多会话可以像浏览器一样开标签。

**三种导航模式**

标题栏导航（文件夹图标切工作区、尾部「…」切会话）：

![标题栏导航 - 切换工作区下拉](docs/images/nav-titlebar-workspace.png)

![标题栏导航 - 切换会话下拉](docs/images/nav-titlebar-session.png)

侧栏导航（悬停侧栏展开、收起后留图标轨道）：

![侧栏导航](docs/images/nav-sidebar.png)

标签页导航（会话像浏览器标签一样排列）：

![标签页导航](docs/images/nav-tabs.png)

**会话底色**（给不同会话上不同底色，一眼区分）：

![会话底色设置](docs/images/session-colors-zh.png)

> 以上均为演示会话，只展示布局；标题栏可直接切换工作区 / 会话。

**解决什么：**
- 切换会话或工作区要来回拖侧栏——直接在标题栏切换。
- 对比多个会话要不停点击——开成并排标签页。
- 所有会话长得一样、难以区分——给每个会话上底色、对齐消息列。
- 想找回过往消息要翻很久或重新敲——上下箭头逐条步进，一键填回输入框。

### 功能

- **标题栏导航**：会话名左侧的文件夹图标切换工作区，尾部「…」切换会话，不再来回拉侧栏。
- **标签页**：多个会话并排成标签，可拖动排序、双击/右键操作。
- **会话底色与内容对齐**：给不同会话上不同的底色做区分；消息列可居中或贴左铺满。
- **消息跳转箭头 + 历史消息**：输入框上方一对箭头逐条跳到自己发过的消息，还能列出本会话全部历史消息一键放回输入框。

### 设置

Settings → Cockpit → **会话导航**，开关即时生效：

![导航设置项](docs/images/settings-zh.png)

| 开关 | 作用 |
| --- | --- |
| 标题栏导航 | 标题栏上的工作区 / 会话快切入口 |
| 标题栏导航悬浮自动展开 | 鼠标悬浮自动展开下拉，移开延时收起；点击可固定 |
| 会话导航箭头 | 输入框上方跳到上一条 / 下一条自己发的消息 |
| 历史消息按钮 | 列出本会话我发过的所有消息，点一条放回输入框 |
| 会话内容对齐 | 消息列与输入框居中，或贴左并铺满右侧 |

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-nav
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
