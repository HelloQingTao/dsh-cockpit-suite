# DSH Cockpit Suite

The all-in-one Cockpit upgrade for DeepSeek Harness: navigation, input box, sidebar, theme, search and auto-resume in one install.

**English** | [中文](#中文)

> This is a single, self-contained plugin — image lightbox and rich-text markdown fences are built in, no extra installs needed. See the [root README](../../README.md) for full feature previews.

**What it solves:**
- Want the whole cockpit upgrade but you have to install and configure each plugin one by one — one install gives you the full set, ready out of the box.
- Piecemeal installs drift out of sync or miss a plugin — one plugin pins every feature together.

## Feature preview

![Cockpit settings overview](docs/images/settings.png)

*Settings → Cockpit: grouped by feature on the left*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

## Includes

- Title-bar navigation, tabs and session background colors
- Task capsule, queue vault, image draft retention and input-box material
- Sidebar rail cleanup, collapsed hover popover and narrow rail mode
- Theme colors, preset themes, wallpapers, textures and effects
- In-session search, workspace content search and snippet quotes
- Auto-resume after restart / rate limit / abnormal end
- Built-in: `dsh-image-lightbox-plus` (image lightbox) and `dsh-markdown-fence` (rich-text markdown fences) — installed automatically

## Settings

Settings → Cockpit; grouped by feature on the left.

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

[English](#dsh-cockpit-suite) | **中文**

Cockpit 全家桶：导航、输入框、侧栏、主题、搜索、自动继续一次装齐。

> 这是一个自包含的单插件，内置图片灯箱与 Markdown 富文本围栏，无需额外安装。完整功能预览见[根 README](../../README.md)。

**解决什么：**
- 想要一整套驾驶舱增强，却要逐个插件安装、逐个配置——一次装齐，开箱即用。
- 分散安装容易版本不齐、漏装某一项——一个插件锁定所有功能。

### 功能预览

![Cockpit 设置总览](docs/images/settings-zh.png)

*Settings → Cockpit：左侧按功能分组*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

### 包含

- 标题栏导航、标签页与会话底色
- 任务胶囊、队列保险箱、图片草稿保留与输入框材质
- 侧栏清轨、收起态悬浮浮层与窄轨模式
- 主题色、预设主题、壁纸、质感与特效
- 会话内搜索、工作区内容搜索与引用
- 重启 / 限流 / 异常三种自动继续
- 内置图片灯箱 `dsh-image-lightbox-plus` 与 Markdown 富文本围栏 `dsh-markdown-fence`，随套件自动安装

### 设置

Settings → Cockpit，左侧按功能分组。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
