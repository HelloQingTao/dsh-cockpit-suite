# DSH Cockpit Rail

Sidebar rail cleanup, collapsed hover popover and narrow rail mode.

**English** | [中文](#中文)

## Feature preview

![Left panel: toolbar, navigation and rail settings](docs/images/left-panel.png)

*Left panel: toolbar, navigation and rail settings*

![Right panel: expand mode and panel settings](docs/images/right-panel.png)

*Right panel: expand mode and panel settings*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-rail
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

## Features

- Rail cleanup: remove leftover empty space after the sidebar collapses, keep the expand button
- Hover popover: hover to expand a quick switcher for workspaces/sessions
- Narrow rail: a thinner icon rail when collapsed

## Settings

Settings → Cockpit → **Sidebar**.

## Compatibility

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- Platform: Web

## License

This project is released under **MIT + Commons Clause**: you are free to use, modify and distribute it, including internal company use;
but you **may not resell** this software or its modified versions, nor offer it as a paid product or service.

For a resale license or business cooperation, contact the author at hellocta@foxmail.com.
See [LICENSE](./LICENSE).

## 中文

[English](#dsh-cockpit-rail) | **中文**

侧栏清轨、收起态悬浮浮层与窄轨模式。

### 功能预览

![左侧栏：工具栏、导航与轨道设置](docs/images/left-panel-zh.png)

*左侧栏：工具栏、导航与轨道设置*

![右侧栏：展开方式与面板设置](docs/images/right-panel-zh.png)

*右侧栏：展开方式与面板设置*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-rail
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### 功能

- 清轨：侧栏收起后去掉残留空白，保留展开按钮
- 悬浮浮层：悬停展开工作区/会话快切
- 窄轨：收起后图标轨更窄

### 设置

Settings → Cockpit → **侧边栏**。

### 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
