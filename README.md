# DSH Cockpit

DeepSeek Harness 的驾驶舱套件：把会话导航、输入框增强、侧栏、主题、搜索等能力拆成独立插件。
可以装全家桶，也可以只装你需要的那一个。

## 包一览

| 包 | 功能 | 安装 |
| --- | --- | --- |
| `dsh-cockpit-suite` | 全家桶，一次装齐下面所有功能 | `dsh plugin add dsh-cockpit-suite` |
| `dsh-cockpit-nav` | 标题栏导航、标签页、并排会话、底色对齐、消息跳转 | `dsh plugin add dsh-cockpit-nav` |
| `dsh-cockpit-composer` | 任务胶囊、队列保险箱、草稿保留、输入框材质与边框 | `dsh plugin add dsh-cockpit-composer` |
| `dsh-cockpit-rail` | 侧栏清轨、收起态悬浮浮层、窄轨模式 | `dsh plugin add dsh-cockpit-rail` |
| `dsh-cockpit-theme` | 主题色、预设主题、壁纸、质感、特效、滚动条 | `dsh plugin add dsh-cockpit-theme` |
| `dsh-cockpit-search` | 会话内搜索、工作区内容搜索、文件名搜索、划选引用 | `dsh plugin add dsh-cockpit-search` |
| `dsh-cockpit-autoresume` | 会话中断后自动继续（重启 / 限流 / 异常三种模式） | `dsh plugin add dsh-cockpit-autoresume` |
| `dsh-image-lightbox-plus` | 图片灯箱：缩放、切换、下载、钉图 | `dsh plugin add dsh-image-lightbox-plus` |
| `dsh-markdown-fence` | 代码块与 Markdown 围栏增强 | `dsh plugin add dsh-markdown-fence` |
| `dsh-cockpit-core` | 公共底座，由上面的包自动安装，无需手动装 | — |

> 每个功能包都依赖 `dsh-cockpit-core`，安装时会自动带上，不用单独装。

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
