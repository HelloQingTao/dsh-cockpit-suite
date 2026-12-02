# DSH Cockpit Core

Cockpit 系列的公共底座：主题 token、对比度守卫、设置页框架、i18n、RPC 与状态同步。

## 功能预览

![Cockpit 套件信息与版本](docs/images/settings.png)

*Cockpit 套件信息与版本*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

## 提供的能力

- 主题 token 与对比度守卫
- 玻璃/质感表面名单
- 设置页框架（cockpitExtensions）
- 多语言文案（中文/英文）
- 宿主 RPC 与状态同步

## 说明

这个包没有独立界面，通常由 `dsh-cockpit-nav` 等功能包自动安装，不需要手动装。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
