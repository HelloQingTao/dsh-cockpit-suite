# DSH Cockpit

DeepSeek Harness 的驾驶舱套件：把会话导航、输入框增强、侧栏、主题、搜索等能力拆成独立插件。
可以装全家桶，也可以只装你需要的那一个。

## 包一览

| 包 | 功能 | 安装 |
| --- | --- | --- |
| [`dsh-cockpit-suite`](./packages/dsh-cockpit-suite/README.md) | 全家桶，一次装齐下面所有功能 | `dsh plugin add dsh-cockpit-suite` |
| [`dsh-cockpit-nav`](./packages/dsh-cockpit-nav/README.md) | 标题栏导航、标签页、底色对齐、消息跳转 | `dsh plugin add dsh-cockpit-nav` |
| [`dsh-cockpit-composer`](./packages/dsh-cockpit-composer/README.md) | 任务胶囊、队列保险箱、草稿保留、输入框材质与边框 | `dsh plugin add dsh-cockpit-composer` |
| [`dsh-cockpit-rail`](./packages/dsh-cockpit-rail/README.md) | 侧栏清轨、收起态悬浮浮层、窄轨模式 | `dsh plugin add dsh-cockpit-rail` |
| [`dsh-cockpit-theme`](./packages/dsh-cockpit-theme/README.md) | 主题色、预设主题、壁纸、质感、特效、滚动条 | `dsh plugin add dsh-cockpit-theme` |
| [`dsh-cockpit-search`](./packages/dsh-cockpit-search/README.md) | 会话内搜索、工作区内容搜索、文件名搜索、划选引用 | `dsh plugin add dsh-cockpit-search` |
| [`dsh-cockpit-autoresume`](./packages/dsh-cockpit-autoresume/README.md) | 会话中断后自动继续（重启 / 限流 / 异常三种模式） | `dsh plugin add dsh-cockpit-autoresume` |
| [`dsh-image-lightbox-plus`](https://www.npmjs.com/package/dsh-image-lightbox-plus) | 图片灯箱：缩放、切换、下载、钉图 | `dsh plugin add dsh-image-lightbox-plus` |
| [`dsh-markdown-fence`](https://www.npmjs.com/package/dsh-markdown-fence) | 代码块与 Markdown 围栏增强 | `dsh plugin add dsh-markdown-fence` |
| [`dsh-cockpit-core`](./packages/dsh-cockpit-core/README.md) | 公共底座，由上面的包自动安装，无需手动装 | — |

> 每个功能包都依赖 `dsh-cockpit-core`，安装时会自动带上，不用单独装。

## 功能预览

### dsh-cockpit-suite · 全家桶（主套装）

![Cockpit 设置总览](./packages/dsh-cockpit-suite/docs/images/settings.png)

一次装齐导航、输入框、侧栏、主题、搜索、自动继续，并内置图片灯箱与 Markdown 卡片增强；Settings → Cockpit 按功能分组统一配置。

### dsh-cockpit-nav · 标题栏导航与标签页

![标签页导航：会话像浏览器标签一样排列](./packages/dsh-cockpit-nav/docs/images/nav-tabs.png)

三种导航模式：标题栏导航、标签页、侧栏（悬停展开 / 收起留图标轨）；另有会话底色、内容对齐与消息跳转。

![导航设置项](./packages/dsh-cockpit-nav/docs/images/settings.png)

### dsh-cockpit-core · 并排会话（底座提供）

![三个会话同屏：主会话 + 右侧两个并行会话](./packages/dsh-cockpit-core/docs/images/overview-3.png)

同一窗口左右分栏对照会话（主会话 + 最多右侧两个），拖到右侧即开列、列宽自动均分、刷新 / 重启后保留。

### dsh-cockpit-composer · 任务胶囊与输入框增强

![任务胶囊：把官方 todo 收进输入框上方，可展开收起](./packages/dsh-cockpit-composer/docs/images/task-capsule.png)

任务胶囊把官方 todo 收进输入框上方；队列保险箱、草稿保留、输入框材质与边框都可调。

![队列保险箱与会话队列设置](./packages/dsh-cockpit-composer/docs/images/session-queue.png)

### dsh-cockpit-rail · 侧栏清轨与窄轨

![左侧栏：工具栏、导航与轨道设置](./packages/dsh-cockpit-rail/docs/images/left-panel.png)

收起侧栏后去掉残留空白、保留展开按钮；悬停可浮层展开工作区 / 会话快切，也能切到更窄的图标轨。

### dsh-cockpit-theme · 主题、壁纸与质感

![主题配色 - 紫色](./packages/dsh-cockpit-theme/docs/images/color-violet.png)

8 种主题配色 + 8 套品牌套装（含深色版），另有渐变 / 静态 / 点阵 / 像素壁纸与个人上传壁纸，可调质感与特效。

![品牌套装 - Ubuntu](./packages/dsh-cockpit-theme/docs/images/distro-ubuntu.png)

![渐变壁纸 - 极光](./packages/dsh-cockpit-theme/docs/images/wallpaper-aurora.png)

![点阵壁纸 - 点阵·炭黑](./packages/dsh-cockpit-theme/docs/images/grid-dots-charcoal.png)

### dsh-cockpit-search · 搜索与引用

![工作区内容搜索与会话内搜索设置](./packages/dsh-cockpit-search/docs/images/search.png)

会话内搜索高亮跳转、Ctrl+H 跨会话工作区搜索、双击 Shift 按文件名搜、划选引用。

### dsh-cockpit-autoresume · 自动继续

![会话保护与自动继续设置](./packages/dsh-cockpit-autoresume/docs/images/session-protection-zh.png)

会话中断后按重启 / 限流 / 异常三种模式自动继续，可配置重试次数与时间窗口。

### dsh-image-lightbox-plus · 图片灯箱

![图片查看器、胶片条与钉图开关](./docs/images/lightbox-settings.png)

点击会话或 Markdown 预览里的图片打开灯箱：缩放、适应、切换、复制、下载、右键钉图。

### dsh-markdown-fence · Markdown 围栏增强

![Markdown 卡片与代码块外观开关](./docs/images/markdown-fence-settings.png)

把 markdown / md 代码围栏渲染成富文本：标题、列表、表格、代码、KaTeX，每块可切源码 / 预览、复制。

## 安装示例

```bash
# 全家桶
dsh plugin add dsh-cockpit-suite

# 只要输入框增强
dsh plugin add dsh-cockpit-composer
```

装完后重启 dsh web（或等热更新），在 **Settings → Cockpit** 里调整各项开关。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 开发

```bash
pnpm install
pnpm -r build
```

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
