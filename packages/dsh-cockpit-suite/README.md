# DSH Cockpit Suite

The all-in-one Cockpit bundle: navigation, input box, sidebar, theme, search and auto-resume in one install.

**English** | [中文](#中文)

> You can also install just one package — see the [root README](../../README.md).

**What it solves:**
- Want the whole cockpit upgrade but you have to install and configure each plugin one by one — one install gives you the full set, ready out of the box.
- Installing piecemeal drifts out of sync or misses a plugin — one bundle pins a compatible set of versions.

## Feature preview

![Cockpit settings overview](docs/images/settings.png)

*Settings → Cockpit: grouped by feature on the left*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

## Includes

- `dsh-cockpit-nav` title-bar navigation and tabs
- `dsh-cockpit-composer` task capsule and queue vault
- `dsh-cockpit-rail` sidebar rail cleanup and hover quick-switch
- `dsh-cockpit-theme` theme, wallpaper and textures
- `dsh-cockpit-search` session/workspace search
- `dsh-cockpit-autoresume` auto-resume
- Works with `dsh-image-lightbox-plus` / `dsh-markdown-fence` if you install them separately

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

> 也可以只装其中一个包，见[根 README](../../README.md)。

**解决什么：**
- 想要一整套驾驶舱增强，却要逐个插件安装、逐个配置——一次装齐，开箱即用。
- 分散安装容易版本不齐、漏装某一项——一个包锁定一整套相容版本。

### 功能预览

![Cockpit 设置总览](docs/images/settings-zh.png)

*Settings → Cockpit：左侧按功能分组*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

### 包含

- `dsh-cockpit-nav` 标题栏导航与标签页
- `dsh-cockpit-composer` 任务胶囊与队列保险箱
- `dsh-cockpit-rail` 侧栏清轨与悬浮快切
- `dsh-cockpit-theme` 主题、壁纸与质感
- `dsh-cockpit-search` 会话/工作区搜索
- `dsh-cockpit-autoresume` 自动继续
- 另装 `dsh-image-lightbox-plus` / `dsh-markdown-fence` 即可获得图片灯箱与 Markdown 卡片增强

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
