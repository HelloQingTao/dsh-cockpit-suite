# DSH Cockpit Core

Cockpit 核心：宿主 RPC、自动继续/搜索服务，以及客户端共享基础设施（主题 token、prefs、设置页框架、i18n）。所有功能包依赖它。

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

单独安装只有核心能力，不包含具体功能界面。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`

## 许可证

MIT
