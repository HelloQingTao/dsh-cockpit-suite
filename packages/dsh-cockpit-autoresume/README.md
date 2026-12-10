# DSH Cockpit Auto-resume

**English** | [中文](#中文)

Automatically resume sessions after interruption.

**What it solves:**
- After a restart, sessions that were running are left dead — auto-resume within a short recovery window.
- A rate limit or quota cuts a run off — wait and retry automatically.
- An abnormal end (error, crash) leaves the session stuck — send a continue message automatically.

## Feature preview

![Session protection and auto-resume settings](docs/images/session-protection-en.png)

*Session protection and auto-resume settings*

## Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-autoresume
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

## Features

- **Auto-resume after restart** — after DSH restarts, any session that was still running resumes on its own. It only fires inside a short recovery window after startup and restores at most a fixed number of sessions per boot (defaults: a 15-minute window, up to 8 sessions), so a crash loop can't relaunch everything at once.
- **Auto-resume after rate limit** — when a run is cut off by the provider's rate limit or quota, it waits and retries automatically, up to a limit (defaults: 3 attempts, 15-minute wait). This path only sends a "continue" message; it does not replay queued messages.
- **Auto-resume after abnormal end** — when a run ends abnormally (error, crash, unexpected interruption), it sends a "continue" message so the session picks up where it left off. Like the rate-limit path, it does not replay the queue.
- **Configurable retries and windows** — every threshold above (recovery window, sessions per boot, rate-limit attempts, default wait) is adjustable in the Session protection panel.

## Settings

Settings → Cockpit → **Session boost** → **Session protection**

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

[English](#dsh-cockpit-auto-resume) | **中文**

会话中断后自动继续。

**解决什么：**
- 重启后原本在跑的会话就断了——在恢复窗口内自动继续。
- 被限流或配额打断——自动等待并重试。
- 异常结束（报错、崩溃）让会话卡住——自动补一条「继续」。

### 功能预览

![会话保护与自动继续设置](docs/images/session-protection-zh.png)

*会话保护与自动继续设置*

### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-autoresume
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### 功能

- **重启自动继续** — DSH 重启后，之前仍在运行的会话会自动接着跑。只在启动后的恢复窗口内、且每次启动最多恢复固定数量（默认：恢复窗口 15 分钟、单次启动最多 8 个会话），避免崩溃循环时一次性拉起太多。
- **限流自动继续** — 运行被服务商限流/额度中断时，自动等待并重试，最多若干次（默认：尝试 3 次、等待 15 分钟）。此路径只补发一条「继续」消息，不重放排队消息。
- **异常自动继续** — 运行异常结束（报错、崩溃、意外中断）时补发「继续」消息，让它接着完成；同样只补「继续」，不重放队列。
- **可配置重试次数与时间窗口** — 以上阈值（恢复窗口、单次启动会话数、限流尝试次数、默认等待）均可在「会话保护」面板调整。

### 设置

Settings → Cockpit → **会话增强** → **会话保护**

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
