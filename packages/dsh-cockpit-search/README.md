# DSH Cockpit Search

会话内搜索、工作区内容搜索、文件名搜索与划选引用。

## 功能预览

![工作区内容搜索与会话内搜索设置](docs/images/search.png)

*工作区内容搜索与会话内搜索设置*

![搜索引用与划选引用设置](docs/images/quotes.png)

*搜索引用与划选引用设置*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-search
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

## 功能

- 会话内搜索：高亮并跳转匹配
- 工作区内容搜索：Ctrl+H 跨会话搜索，结果在右栏预览
- 双击 Shift：按文件名搜索
- 预览划选引用

## 设置

Settings → Cockpit → **Search & quotes**。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
