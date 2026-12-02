# DSH Cockpit Suite

Cockpit 全家桶：导航、输入框、侧栏、主题、搜索、自动继续一次装齐。

> 也可以只装其中一个包，见[根 README](../../README.md)。

## 功能预览

![Cockpit 设置总览](docs/images/settings.png)

*Settings → Cockpit：左侧按功能分组*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

## 包含

- `dsh-cockpit-nav` 标题栏导航与标签页
- `dsh-cockpit-composer` 任务胶囊与队列保险箱
- `dsh-cockpit-rail` 侧栏清轨与悬浮快切
- `dsh-cockpit-theme` 主题、壁纸与质感
- `dsh-cockpit-search` 会话/工作区搜索
- `dsh-cockpit-autoresume` 自动继续
- 内置图片灯箱与 Markdown 卡片增强

## 设置

Settings → Cockpit，左侧按功能分组。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
