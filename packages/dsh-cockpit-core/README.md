# DSH Cockpit Core

The shared base of the Cockpit family: theme tokens, contrast guard, settings-page framework, i18n, RPC and state sync.

**English** | [中文](#中文)

**What it solves:**
- Each cockpit feature would otherwise ship its own theme tokens, contrast guard and i18n — one shared base keeps them consistent.
- Installing the base by hand is a hassle — feature packages pull core in automatically, no manual install.

## Feature preview

![Cockpit suite info and versions](docs/images/settings.png)

*Cockpit suite info and versions*

**Side-by-side sessions** (main session + up to two sessions on the right): split the same window to compare sessions without interfering; drag a session to the right to open a column, widths auto-balance, and the layout survives refresh/restart.

![Two sessions side by side](docs/images/overview-2.png)

![Three sessions on one screen](docs/images/overview-3.png)

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

## What it provides

- Theme tokens and contrast guard
- Glass/texture surface registry
- Settings-page framework (cockpitExtensions)
- Localized copy (Chinese/English)
- Host RPC and state sync

## Notes

Apart from the side-by-side sessions feature above, this package has no standalone settings UI. It is usually installed automatically by feature packages such as `dsh-cockpit-nav`; you do not need to install it manually.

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

[English](#dsh-cockpit-core) | **中文**

Cockpit 系列的公共底座：主题 token、对比度守卫、设置页框架、i18n、RPC 与状态同步。

**解决什么：**
- 各功能包各自维护主题 token、对比度守卫、i18n 会不一致——公共底座统一。
- 手动装底座麻烦——功能包自动带上 core，无需手动安装。

### 功能预览

![Cockpit 套件信息与版本](docs/images/settings-zh.png)

*Cockpit 套件信息与版本*

**并排会话**（主会话 + 最多右侧两个会话）：同一窗口左右分栏对照会话，互不打扰；把会话拖到右侧即开一列，列宽自动均分，刷新 / 重启后仍保留。

![两个会话并排](docs/images/overview-2.png)

![三个会话同屏](docs/images/overview-3.png)

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

### 提供的能力

- 主题 token 与对比度守卫
- 玻璃/质感表面名单
- 设置页框架（cockpitExtensions）
- 多语言文案（中文/英文）
- 宿主 RPC 与状态同步

### 说明

除上面的「并排会话」外，这个包没有独立设置界面，通常由 `dsh-cockpit-nav` 等功能包自动安装，不需要手动装。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
