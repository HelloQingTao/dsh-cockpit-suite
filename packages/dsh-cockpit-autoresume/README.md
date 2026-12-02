# DSH Cockpit Auto-resume

会话中断后自动继续。

## 功能预览

![会话保护与自动继续设置](docs/images/session-protection.png)

*会话保护与自动继续设置*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-autoresume
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

## 功能

- 重启自动继续
- 限流自动继续
- 异常自动继续
- 可配置重试次数与时间窗口

## 设置

Settings → Cockpit → **Auto-resume**。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
