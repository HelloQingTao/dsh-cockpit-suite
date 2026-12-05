# DSH Cockpit Search

In-session search, workspace content search, file-name search and snippet quotes.

**English** | [中文](#中文)

## Feature preview

![Workspace content search and in-session search settings](docs/images/search.png)

*Workspace content search and in-session search settings*

![Search quotes and selection quotes settings](docs/images/quotes.png)

*Search quotes and selection quotes settings*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-search
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

## Features

- In-session search: highlight and jump to matches
- Workspace content search: Ctrl+H to search across sessions, results previewed in the right panel
- Double-tap Shift: search by file name
- Preview selection quotes

## Settings

Settings → Cockpit → **Search & quotes**.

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

[English](#dsh-cockpit-search) | **中文**

会话内搜索、工作区内容搜索、文件名搜索与划选引用。

### 功能预览

![工作区内容搜索与会话内搜索设置](docs/images/search-zh.png)

*工作区内容搜索与会话内搜索设置*

![搜索引用与划选引用设置](docs/images/quotes-zh.png)

*搜索引用与划选引用设置*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-search
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### 功能

- 会话内搜索：高亮并跳转匹配
- 工作区内容搜索：Ctrl+H 跨会话搜索，结果在右栏预览
- 双击 Shift：按文件名搜索
- 预览划选引用

### 设置

Settings → Cockpit → **搜索与引用**。

### 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
