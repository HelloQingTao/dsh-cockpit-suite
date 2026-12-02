# DSH Cockpit Rail

侧栏清轨、收起态悬浮浮层与窄轨模式。

## 功能预览

![左侧栏：工具栏、导航与轨道设置](docs/images/left-panel.png)

*左侧栏：工具栏、导航与轨道设置*

![右侧栏：展开方式与面板设置](docs/images/right-panel.png)

*右侧栏：展开方式与面板设置*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-rail
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

## 功能

- 清轨：侧栏收起后去掉残留空白，保留展开按钮
- 悬浮浮层：悬停展开工作区/会话快切
- 窄轨：收起后图标轨更窄

## 设置

Settings → Cockpit → **Rail**。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
