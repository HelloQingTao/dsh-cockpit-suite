# DSH Cockpit

The cockpit suite for DeepSeek Harness: session navigation, input-box enhancements, sidebar, theme, search and more — split into independent plugins. Install the whole bundle, or just the one you need.

**English** | [中文](#中文)

---

## Overview

![Cockpit settings overview](packages/dsh-cockpit-suite/docs/images/settings.png)

*Settings → Cockpit: grouped by feature on the left*

### Packages

| Package | What it does | Pain point solved | Install |
| --- | --- | --- | --- |
| [dsh-cockpit-suite](packages/dsh-cockpit-suite/README.md) | All-in-one bundle: navigation, input box, sidebar, theme, search and auto-resume in one install | One install gives you the whole cockpit upgrade | `dsh plugin add dsh-cockpit-suite` |
| [dsh-cockpit-nav](packages/dsh-cockpit-nav/README.md) | Title-bar navigation, tabs, background-color alignment, message jumping | Title-bar switching, tabs and message jump | `dsh plugin add dsh-cockpit-nav` |
| [dsh-cockpit-composer](packages/dsh-cockpit-composer/README.md) | Task capsule, queue vault, draft retention, input-box material and border | Keep todos, queued messages and drafts safe | `dsh plugin add dsh-cockpit-composer` |
| [dsh-cockpit-rail](packages/dsh-cockpit-rail/README.md) | Sidebar rail cleanup, collapsed hover popover, narrow rail mode | Reclaim blank space from the collapsed sidebar | `dsh plugin add dsh-cockpit-rail` |
| [dsh-cockpit-theme](packages/dsh-cockpit-theme/README.md) | Theme colors, preset themes, wallpapers, textures, effects, scrollbars | Personalize theme, wallpaper and textures | `dsh plugin add dsh-cockpit-theme` |
| [dsh-cockpit-search](packages/dsh-cockpit-search/README.md) | In-session search, workspace content search, file-name search, snippet quotes | Find messages or files without endless scrolling | `dsh plugin add dsh-cockpit-search` |
| [dsh-cockpit-autoresume](packages/dsh-cockpit-autoresume/README.md) | Auto-resume after restart / rate limit / abnormal end | Interrupted runs continue automatically | `dsh plugin add dsh-cockpit-autoresume` |
| [dsh-cockpit-core](packages/dsh-cockpit-core/README.md) | Shared base (theme tokens, contrast guard, settings framework, i18n). Installed automatically — no manual install | Shared base that keeps every feature consistent | — |

> Every feature package depends on `dsh-cockpit-core`, which is installed automatically. You can install one package or the whole bundle.

### Companion plugins

Image lightbox and Markdown enhancement are **separate plugins** (not part of this repository). Install them on your own if you want those features:

- `dsh-image-lightbox-plus` — image lightbox: zoom, switch, download, pin
- `dsh-markdown-fence` — render markdown / md fences as rich text (headings, lists, tables, code, KaTeX)

The suite works with them once installed; it does not bundle them.

### What's new

- **Plugin gallery** — browse and add companion plugins in one place from Settings → Cockpit → More plugins.
- **Image position markers** — images added in the composer are auto-numbered as `[图片N]` in the message text; deleting one renumbers the rest.

## dsh-cockpit-suite · The all-in-one bundle

The all-in-one Cockpit bundle: navigation, input box, sidebar, theme, search and auto-resume in one install.

**What it solves:**
- Want the whole cockpit upgrade but you have to install and configure each plugin one by one — one install gives you the full set, ready out of the box.
- Installing piecemeal drifts out of sync or misses a plugin — one bundle pins a compatible set of versions.

### Feature preview

![Cockpit settings overview](packages/dsh-cockpit-suite/docs/images/settings.png)

*Settings → Cockpit: grouped by feature on the left*

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

### Includes

- `dsh-cockpit-nav` title-bar navigation and tabs
- `dsh-cockpit-composer` task capsule and queue vault
- `dsh-cockpit-rail` sidebar rail cleanup and hover quick-switch
- `dsh-cockpit-theme` theme, wallpaper and textures
- `dsh-cockpit-search` session/workspace search
- `dsh-cockpit-autoresume` auto-resume
- Works with `dsh-image-lightbox-plus` / `dsh-markdown-fence` if you install them separately

### Settings

Settings → Cockpit; grouped by feature on the left.

## dsh-cockpit-nav · Title-bar navigation & tabs

Title-bar navigation, tabs, background-color alignment and message jumping — the navigation enhancement of the Cockpit suite.
After installing it, workspace and session switching move onto the session title bar, and multiple sessions can be opened as browser-like tabs.

**Three navigation modes**

Title-bar navigation (folder icon switches workspace, trailing “…” switches session):

![Title-bar navigation - switch workspace dropdown](packages/dsh-cockpit-nav/docs/images/nav-titlebar-workspace.png)

![Title-bar navigation - switch session dropdown](packages/dsh-cockpit-nav/docs/images/nav-titlebar-session.png)

Sidebar navigation (hover to expand the sidebar; keeps an icon rail when collapsed):

![Sidebar navigation](packages/dsh-cockpit-nav/docs/images/nav-sidebar.png)

Tab navigation (sessions arranged like browser tabs):

![Tab navigation](packages/dsh-cockpit-nav/docs/images/nav-tabs.png)

**Session background colors** (give different sessions different background colors to tell them apart at a glance):

![Session background color settings](packages/dsh-cockpit-nav/docs/images/session-colors.png)

> All of the above are demo sessions showing only the layout; the title bar can switch workspace/session directly.

**What it solves:**
- Switching sessions or workspaces means dragging the sidebar back and forth — switch right from the title bar.
- Comparing several sessions means non-stop clicking — open them as side-by-side tabs.
- Every session looks identical and is hard to tell apart — give each a background color and align the message column.
- Getting back to an earlier message means long scrolling or retyping — jump arrows step through your sent messages and refill one with a click.

### Features

- **Title-bar navigation**: the folder icon left of the session name switches workspaces, the trailing “…” switches sessions — no more dragging the sidebar back and forth.
- **Tabs**: multiple sessions as side-by-side tabs; drag to reorder, double-click/right-click to operate.
- **Session background colors and content alignment**: give each session a different background color; the message column can be centered or left-aligned filling the width.
- **Message jump arrows + history**: a pair of arrows above the input box step through the messages you sent; also lists all history messages of the session to put back into the input box with one click.

### Settings

Settings → Cockpit → **Sessions & navigation**, toggles apply instantly:

![Navigation settings](packages/dsh-cockpit-nav/docs/images/settings.png)

| Toggle | Purpose |
| --- | --- |
| Title-bar navigation | Quick workspace/session switch entries on the title bar |
| Auto-expand title-bar nav on hover | Hover to auto-expand the dropdown, collapse on leave with delay; click to pin |
| Session navigation arrows | Jump to the previous/next message you sent, above the input box |
| History messages button | List all messages you sent in this session; click one to put it back into the input box |
| Session content alignment | Center the message column and input box, or left-align and fill the right side |

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-nav
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

## dsh-cockpit-composer · Task capsule & input box

Task capsule, queue vault, image draft retention, input-box materials, and hiding the official models.

**What it solves:**
- Official todos get lost above the input box — collect them into a task capsule.
- Queued messages vanish when the app restarts — persist and restore the queue.
- Unsent images and files disappear when switching sessions or refreshing — keep drafts.
- The input box looks plain and is hard to tell apart — adjustable border and material.
- The official DeepSeek model groups clutter the picker — hide them with two switches.

### Feature preview

![Task capsule: collect official todos above the input box, collapsible](packages/dsh-cockpit-composer/docs/images/task-capsule.png)

*Task capsule: collect official todos above the input box, collapsible*

![Input-box border and material settings](packages/dsh-cockpit-composer/docs/images/bottom-input.png)

*Input-box border and material settings*

![Queue vault and session queue settings](packages/dsh-cockpit-composer/docs/images/session-queue.png)

*Queue vault and session queue settings*

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-composer
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

### Features

- Task capsule: collect official todos above the input box, expand/collapse
- Queue vault: fixes the official queue losing queued messages on restart — persisted per conversation and restorable (see below)
- Draft retention: unsent **images and files** survive switching sessions or refreshing the page (no re-upload), and are re-staged if an image breaks after a restart (see below)
- Input-box border and material
- Hide the official models: two switches hide the *DeepSeek Account* and *DeepSeek API* model groups from the picker and the settings Models page (see below)

### Draft retention

**Keep image drafts in the composer** (Settings → Cockpit → Input box → *Keep image drafts*): images and files you added but haven't sent stay when you switch to another session and back, or refresh the page — no re-upload. If an unsent image breaks after an app restart, **Repair image drafts after restart** re-stages it automatically so sending still works instead of complaining the image wasn't uploaded.

### Hide official models

Under **Settings → Cockpit → Session boost → Models** there are two switches (they take effect in the model picker too):

- **Hide DeepSeek Account models** — hides the *DeepSeek Account* group (account-login DeepSeek-V4.1-Flash / V4-Pro).
- **Hide DeepSeek API models** — hides the *DeepSeek* group (API-key DeepSeek-V4.1-Flash / V4-Pro).

Both act on the model picker and the settings Models page, leaving only your own models.

![Hide the two official model groups in Settings → Cockpit → Models](packages/dsh-cockpit-composer/docs/images/models.png)

*Hide the two official model groups (DeepSeek Account / DeepSeek API)*

### Queue vault

**Queue persistence** (Settings → Cockpit → Session queue → *Queue persistence*) keeps a per-conversation snapshot of queued messages — fixing the official queue dropping your queued messages on restart. After a restart, a **"N queued messages can be restored"** hint appears above the input box — click it to restore.

- **Restore panel**: put back / delete / preview images / expand each message, or **Restore all**. When the queue is empty it asks once first, because the first restored message starts running immediately.
- **Per-message buttons** (left → right):
  - Shield — a status mark meaning "this message is protected" (not clickable).
  - Fork — fork this queued message into a new session (optionally open it side by side).
  - Run now (▶) — start this queued message right away when idle (use ↑ to steer while running).
  - Pull back (↺) — move the text and images back into the input box and remove it from the queue, to edit and resend.
  - Drag handle — reorder the queue. Host buttons (e.g. delete) stay as-is.

### Settings

Settings → Cockpit → **Input box** (task capsule, queue persistence, draft retention, input-box border/material, image position markers).
Queue buttons: **Session queue** → Pull back to edit / Run now / Auto-send first on stop / Open fork side by side.

## dsh-cockpit-rail · Sidebar rail

Sidebar rail cleanup, collapsed hover popover and narrow rail mode.

**What it solves:**
- After the sidebar collapses, leftover blank space wastes room — rail cleanup.
- Switching sessions requires expanding the sidebar again — hover quick-switch popover.
- The collapsed sidebar is still too wide — a narrower icon rail.

### Feature preview

![Left panel: toolbar, navigation and rail settings](packages/dsh-cockpit-rail/docs/images/left-panel.png)

*Left panel: toolbar, navigation and rail settings*

![Right panel: expand mode and panel settings](packages/dsh-cockpit-rail/docs/images/right-panel.png)

*Right panel: expand mode and panel settings*

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-rail
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

### Features

- Rail cleanup: remove leftover empty space after the sidebar collapses, keep the expand button
- Hover popover: hover to expand a quick switcher for workspaces/sessions
- Narrow rail: a thinner icon rail when collapsed

### Settings

Settings → Cockpit → **Sidebar**.

## dsh-cockpit-theme · Theme, wallpapers & textures

Theme colors, preset themes, wallpapers, textures, effects and scrollbars.

**What it solves:**
- Built-in themes are limited and every DSH looks the same — pick from preset themes, brand kits, wallpapers, textures and effects.
- Personalizing has nowhere to start — upload your own wallpaper and tune colors, texture and material in one panel.

### Feature preview

#### Color themes (8)
**Purple**

![Theme color - Purple](packages/dsh-cockpit-theme/docs/images/color-violet.webp)

**Official blue**

![Theme color - Official blue](packages/dsh-cockpit-theme/docs/images/color-official.webp)

**Cyan**

![Theme color - Cyan](packages/dsh-cockpit-theme/docs/images/color-cyan.webp)

**Teal**

![Theme color - Teal](packages/dsh-cockpit-theme/docs/images/color-teal.webp)

**Amber**

![Theme color - Amber](packages/dsh-cockpit-theme/docs/images/color-amber.webp)

**Red**

![Theme color - Red](packages/dsh-cockpit-theme/docs/images/color-red.webp)

**Rose**

![Theme color - Rose](packages/dsh-cockpit-theme/docs/images/color-rose.webp)

**Pink**

![Theme color - Pink](packages/dsh-cockpit-theme/docs/images/color-pink.webp)

#### Brand kits (8, palette + signature background; one light and one dark each)
**Ubuntu**
Light / dark:

![Brand kit - Ubuntu (light)](packages/dsh-cockpit-theme/docs/images/distro-ubuntu.webp)

![Brand kit - Ubuntu (dark)](packages/dsh-cockpit-theme/docs/images/distro-ubuntu-dark.webp)

**Arch**
Light / dark:

![Brand kit - Arch (light)](packages/dsh-cockpit-theme/docs/images/distro-arch.webp)

![Brand kit - Arch (dark)](packages/dsh-cockpit-theme/docs/images/distro-arch-dark.webp)

**Debian**
Light / dark:

![Brand kit - Debian (light)](packages/dsh-cockpit-theme/docs/images/distro-debian.webp)

![Brand kit - Debian (dark)](packages/dsh-cockpit-theme/docs/images/distro-debian-dark.webp)

**Fedora**
Light / dark:

![Brand kit - Fedora (light)](packages/dsh-cockpit-theme/docs/images/distro-fedora.webp)

![Brand kit - Fedora (dark)](packages/dsh-cockpit-theme/docs/images/distro-fedora-dark.webp)

**Mint**
Light / dark:

![Brand kit - Mint (light)](packages/dsh-cockpit-theme/docs/images/distro-mint.webp)

![Brand kit - Mint (dark)](packages/dsh-cockpit-theme/docs/images/distro-mint-dark.webp)

**openSUSE**
Light / dark:

![Brand kit - openSUSE (light)](packages/dsh-cockpit-theme/docs/images/distro-opensuse.webp)

![Brand kit - openSUSE (dark)](packages/dsh-cockpit-theme/docs/images/distro-opensuse-dark.webp)

**Manjaro**
Light / dark:

![Brand kit - Manjaro (light)](packages/dsh-cockpit-theme/docs/images/distro-manjaro.webp)

![Brand kit - Manjaro (dark)](packages/dsh-cockpit-theme/docs/images/distro-manjaro-dark.webp)

**KDE Plasma**
Light / dark:

![Brand kit - KDE Plasma (light)](packages/dsh-cockpit-theme/docs/images/distro-kde.webp)

![Brand kit - KDE Plasma (dark)](packages/dsh-cockpit-theme/docs/images/distro-kde-dark.webp)

#### Gradient wallpapers (6, one light and one dark each)
**Aurora**
Light / dark:

![Gradient wallpaper - Aurora (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-aurora.webp)

![Gradient wallpaper - Aurora (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-aurora-dark.webp)

**Sunset**
Light / dark:

![Gradient wallpaper - Sunset (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-sunset.webp)

![Gradient wallpaper - Sunset (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-sunset-dark.webp)

**Ocean**
Light / dark:

![Gradient wallpaper - Ocean (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-ocean.webp)

![Gradient wallpaper - Ocean (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-ocean-dark.webp)

**Forest**
Light / dark:

![Gradient wallpaper - Forest (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-forest.webp)

![Gradient wallpaper - Forest (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-forest-dark.webp)

**Midnight**
Light / dark:

![Gradient wallpaper - Midnight (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-midnight.webp)

![Gradient wallpaper - Midnight (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-midnight-dark.webp)

**Peach**
Light / dark:

![Gradient wallpaper - Peach (light)](packages/dsh-cockpit-theme/docs/images/wallpaper-peach.webp)

![Gradient wallpaper - Peach (dark)](packages/dsh-cockpit-theme/docs/images/wallpaper-peach-dark.webp)

#### Static wallpapers (built-in scenery; you can also upload your own)
**Misty Pines**

![Static wallpaper - Misty Pines](packages/dsh-cockpit-theme/docs/images/static-pines.webp)

**Deep Tide**

![Static wallpaper - Deep Tide](packages/dsh-cockpit-theme/docs/images/static-deep-tide.webp)

#### Dot-grid wallpapers (3, spacing/density adjustable)
**Charcoal**

![Dot-grid wallpaper - Charcoal](packages/dsh-cockpit-theme/docs/images/grid-dots-charcoal.webp)

**Mist**

![Dot-grid wallpaper - Mist](packages/dsh-cockpit-theme/docs/images/grid-dots-mist.webp)

**Accent**

![Dot-grid wallpaper - Accent](packages/dsh-cockpit-theme/docs/images/grid-dots-accent.webp)

#### Pixel wallpapers (6, one light and one dark base each)
**Misty Pines**
Light / dark:

![Pixel wallpaper - Misty Pines (light)](packages/dsh-cockpit-theme/docs/images/pixel-pines.webp)

![Pixel wallpaper - Misty Pines (dark)](packages/dsh-cockpit-theme/docs/images/pixel-pines-dark.webp)

**Starfall**
Light / dark:

![Pixel wallpaper - Starfall (light)](packages/dsh-cockpit-theme/docs/images/pixel-starfall.webp)

![Pixel wallpaper - Starfall (dark)](packages/dsh-cockpit-theme/docs/images/pixel-starfall-dark.webp)

**Violet Ridges**
Light / dark:

![Pixel wallpaper - Violet Ridges (light)](packages/dsh-cockpit-theme/docs/images/pixel-ridges.webp)

![Pixel wallpaper - Violet Ridges (dark)](packages/dsh-cockpit-theme/docs/images/pixel-ridges-dark.webp)

**Amber Dunes**
Light / dark:

![Pixel wallpaper - Amber Dunes (light)](packages/dsh-cockpit-theme/docs/images/pixel-dunes.webp)

![Pixel wallpaper - Amber Dunes (dark)](packages/dsh-cockpit-theme/docs/images/pixel-dunes-dark.webp)

**Tundra Fireflies**
Light / dark:

![Pixel wallpaper - Tundra Fireflies (light)](packages/dsh-cockpit-theme/docs/images/pixel-fireflies.webp)

![Pixel wallpaper - Tundra Fireflies (dark)](packages/dsh-cockpit-theme/docs/images/pixel-fireflies-dark.webp)

**Deep Tide**
Light / dark:

![Pixel wallpaper - Deep Tide (light)](packages/dsh-cockpit-theme/docs/images/pixel-tide.webp)

![Pixel wallpaper - Deep Tide (dark)](packages/dsh-cockpit-theme/docs/images/pixel-tide-dark.webp)

> Dynamic wallpapers (video/GIF) and custom images are uploaded locally; there are no built-in presets. After uploading, preview them instantly in Wallpaper settings.

#### Personal uploaded wallpapers (static images; preview instantly after upload)
**Countryside**

![Personal wallpaper effect - Countryside](packages/dsh-cockpit-theme/docs/images/effect-uploaded-countryside.webp)

**London Landmarks**

![Personal wallpaper effect - London](packages/dsh-cockpit-theme/docs/images/effect-uploaded-london.webp)

**Old Village**

![Personal wallpaper effect - Village](packages/dsh-cockpit-theme/docs/images/effect-uploaded-village.webp)

**Looking up at the sky**

![Personal wallpaper effect - Sky](packages/dsh-cockpit-theme/docs/images/effect-uploaded-sky.webp)

**Mountain forest**

![Personal wallpaper effect - Mountain](packages/dsh-cockpit-theme/docs/images/effect-uploaded-mountain.webp)

**City night**

![Personal wallpaper effect - City night](packages/dsh-cockpit-theme/docs/images/effect-uploaded-citynight.webp)

**Boat in the woods**

![Personal wallpaper effect - Boat](packages/dsh-cockpit-theme/docs/images/effect-uploaded-boat.webp)

**Looking up at a giant tree**

![Personal wallpaper effect - Forest](packages/dsh-cockpit-theme/docs/images/effect-uploaded-forest.webp)

**Western Sichuan peaks**

![Personal wallpaper effect - Peak](packages/dsh-cockpit-theme/docs/images/effect-uploaded-peaknight.webp)

**Grazing in the woods**

![Personal wallpaper effect - Cattle](packages/dsh-cockpit-theme/docs/images/effect-uploaded-cattle.webp)

> The above show the real UI with the wallpaper applied (including the text contrast guard). Dynamic wallpapers (video/GIF) are supported too and preview instantly in Wallpaper settings.

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-theme
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

### Features

- Theme colors and preset themes
- Wallpapers: static images, video, gradients
- Textures: grain, paper, fine sand, grid, brushed, dot-grid
- Effects: glow, dot-grid; ink underlay
- Material library: bubbles, avatars, borders

### Settings

Settings → Cockpit → **Appearance**.

## dsh-cockpit-search · Search & quotes

In-session search, workspace content search, file-name search and snippet quotes.

**What it solves:**
- Finding an earlier message means scrolling forever — in-session search highlights and jumps to matches.
- Content is scattered across many sessions — Ctrl+H searches the whole workspace with right-panel preview.
- You cannot find a file by name quickly — double-tap Shift to search file names, and selection quotes preview too.

### Feature preview

![Workspace content search and in-session search settings](packages/dsh-cockpit-search/docs/images/search.png)

*Workspace content search and in-session search settings*

![Search quotes and selection quotes settings](packages/dsh-cockpit-search/docs/images/quotes.png)

*Search quotes and selection quotes settings*

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-search
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

### Features

- In-session search: highlight and jump to matches
- Workspace content search: Ctrl+H to search across sessions, results previewed in the right panel
- Double-tap Shift: search by file name
- Preview selection quotes

### Settings

Settings → Cockpit → **Search & quotes**.

## dsh-cockpit-autoresume · Auto-resume

Automatically resume sessions after interruption.

**What it solves:**
- After a restart, sessions that were running are left dead — auto-resume within a short recovery window.
- A rate limit or quota cuts a run off — wait and retry automatically.
- An abnormal end (error, crash) leaves the session stuck — send a continue message automatically.

### Feature preview

![Session protection and auto-resume settings](packages/dsh-cockpit-autoresume/docs/images/session-protection-en.png)

*Session protection and auto-resume settings*

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-autoresume
```

This automatically installs and activates the shared base `dsh-cockpit-core`; no separate install is needed.

### Features

- **Auto-resume after restart** — after DSH restarts, any session that was still running resumes on its own. It only fires inside a short recovery window after startup and restores at most a fixed number of sessions per boot (defaults: a 15-minute window, up to 8 sessions), so a crash loop can't relaunch everything at once.
- **Auto-resume after rate limit** — when a run is cut off by the provider's rate limit or quota, it waits and retries automatically, up to a limit (defaults: 3 attempts, 15-minute wait). This path only sends a "continue" message; it does not replay queued messages.
- **Auto-resume after abnormal end** — when a run ends abnormally (error, crash, unexpected interruption), it sends a "continue" message so the session picks up where it left off. Like the rate-limit path, it does not replay the queue.
- **Configurable retries and windows** — every threshold above (recovery window, sessions per boot, rate-limit attempts, default wait) is adjustable in the Session protection panel.

### Settings

Settings → Cockpit → **Session boost** → **Session protection**

## dsh-cockpit-core · Shared base

The shared base of the Cockpit family: theme tokens, contrast guard, settings-page framework, i18n, RPC and state sync.

**What it solves:**
- Each cockpit feature would otherwise ship its own theme tokens, contrast guard and i18n — one shared base keeps them consistent.
- Installing the base by hand is a hassle — feature packages pull core in automatically, no manual install.

### Feature preview

![Cockpit suite info and versions](packages/dsh-cockpit-core/docs/images/settings.png)

*Cockpit suite info and versions*

**Side-by-side sessions** (main session + up to two sessions on the right): split the same window to compare sessions without interfering; drag a session to the right to open a column, widths auto-balance, and the layout survives refresh/restart.

![Two sessions side by side](packages/dsh-cockpit-core/docs/images/overview-2.png)

![Three sessions on one screen](packages/dsh-cockpit-core/docs/images/overview-3.png)

### Install

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

### What it provides

- Theme tokens and contrast guard
- Glass/texture surface registry
- Settings-page framework (cockpitExtensions)
- Localized copy (Chinese/English)
- Host RPC and state sync

### Notes

Apart from the side-by-side sessions feature above, this package has no standalone settings UI. It is usually installed automatically by feature packages such as `dsh-cockpit-nav`; you do not need to install it manually.

## Compatibility

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- Platform: Web

## Development

```bash
pnpm install
pnpm -r build
```

## License

This project is released under **MIT + Commons Clause**: you are free to use, modify and distribute it, including internal company use; but you **may not resell** this software or its modified versions, nor offer it as a paid product or service.

For a resale license or business cooperation, contact the author at hellocta@foxmail.com. See [LICENSE](./LICENSE).

---

## 中文

[English](#dsh-cockpit) | **中文**

### 概览

![Cockpit 设置总览](packages/dsh-cockpit-suite/docs/images/settings-zh.png)

*Settings → Cockpit：左侧按功能分组*

#### 包一览

| 包 | 功能 | 解决的痛点 | 安装 |
| --- | --- | --- | --- |
| [dsh-cockpit-suite](packages/dsh-cockpit-suite/README.md) | 全家桶：导航、输入框、侧栏、主题、搜索、自动继续一次装齐 | 一次装齐全套驾驶舱增强 | `dsh plugin add dsh-cockpit-suite` |
| [dsh-cockpit-nav](packages/dsh-cockpit-nav/README.md) | 标题栏导航、标签页、底色对齐、消息跳转 | 标题栏切会话、标签页与消息跳转 | `dsh plugin add dsh-cockpit-nav` |
| [dsh-cockpit-composer](packages/dsh-cockpit-composer/README.md) | 任务胶囊、队列保险箱、草稿保留、输入框材质与边框 | 待办、排队消息与草稿不丢 | `dsh plugin add dsh-cockpit-composer` |
| [dsh-cockpit-rail](packages/dsh-cockpit-rail/README.md) | 侧栏清轨、收起态悬浮浮层、窄轨模式 | 收回侧栏收起的空白 | `dsh plugin add dsh-cockpit-rail` |
| [dsh-cockpit-theme](packages/dsh-cockpit-theme/README.md) | 主题色、预设主题、壁纸、质感、特效、滚动条 | 个性化主题、壁纸与质感 | `dsh plugin add dsh-cockpit-theme` |
| [dsh-cockpit-search](packages/dsh-cockpit-search/README.md) | 会话内搜索、工作区内容搜索、文件名搜索、划选引用 | 不用翻半天就能找到消息或文件 | `dsh plugin add dsh-cockpit-search` |
| [dsh-cockpit-autoresume](packages/dsh-cockpit-autoresume/README.md) | 会话中断后自动继续（重启 / 限流 / 异常三种模式） | 中断的会话自动继续 | `dsh plugin add dsh-cockpit-autoresume` |
| [dsh-cockpit-core](packages/dsh-cockpit-core/README.md) | 公共底座（主题 token、对比度守卫、设置页框架、i18n）。自动安装，无需手动装 | 公共底座，各功能保持一致 | — |

> 每个功能包都依赖 `dsh-cockpit-core`，安装时自动带上。可以只装一个，也可以装全家桶。

#### 配套插件

图片灯箱与 Markdown 增强是**独立插件**（不在本仓库内），需要时请自行单独安装：

- `dsh-image-lightbox-plus` —— 图片灯箱：缩放、切换、下载、钉图
- `dsh-markdown-fence` —— 把 markdown / md 围栏渲染成富文本（标题、列表、表格、代码、KaTeX）

全家桶装上它们后即可联动，但不会内置打包。

#### 新增功能

- **插件画廊** —— 在「设置 → Cockpit → 更多插件」里一屏浏览并添加配套插件。
- **图片位置标记** —— 在输入框添加图片后，正文自动按顺序标 `[图片N]`，删掉一张其余顺延重编号。

### dsh-cockpit-suite · 全家桶

Cockpit 全家桶：导航、输入框、侧栏、主题、搜索、自动继续一次装齐。

**解决什么：**
- 想要一整套驾驶舱增强，却要逐个插件安装、逐个配置——一次装齐，开箱即用。
- 分散安装容易版本不齐、漏装某一项——一个包锁定一整套相容版本。

#### 功能预览

![Cockpit 设置总览](packages/dsh-cockpit-suite/docs/images/settings-zh.png)

*Settings → Cockpit：左侧按功能分组*

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-suite
```

#### 包含

- `dsh-cockpit-nav` 标题栏导航与标签页
- `dsh-cockpit-composer` 任务胶囊与队列保险箱
- `dsh-cockpit-rail` 侧栏清轨与悬浮快切
- `dsh-cockpit-theme` 主题、壁纸与质感
- `dsh-cockpit-search` 会话/工作区搜索
- `dsh-cockpit-autoresume` 自动继续
- 另装 `dsh-image-lightbox-plus` / `dsh-markdown-fence` 即可获得图片灯箱与 Markdown 卡片增强

#### 设置

Settings → Cockpit，左侧按功能分组。

### dsh-cockpit-nav · 标题栏导航与标签页

标题栏导航、标签页、底色对齐与消息跳转——驾驶舱套件的导航增强包。
装它之后，工作区和会话的切换直接搬到会话标题栏上，多会话可以像浏览器一样开标签。

**三种导航模式**

标题栏导航（文件夹图标切工作区、尾部「…」切会话）：

![标题栏导航 - 切换工作区下拉](packages/dsh-cockpit-nav/docs/images/nav-titlebar-workspace.png)

![标题栏导航 - 切换会话下拉](packages/dsh-cockpit-nav/docs/images/nav-titlebar-session.png)

侧栏导航（悬停侧栏展开、收起后留图标轨道）：

![侧栏导航](packages/dsh-cockpit-nav/docs/images/nav-sidebar.png)

标签页导航（会话像浏览器标签一样排列）：

![标签页导航](packages/dsh-cockpit-nav/docs/images/nav-tabs.png)

**会话底色**（给不同会话上不同底色，一眼区分）：

![会话底色设置](packages/dsh-cockpit-nav/docs/images/session-colors-zh.png)

> 以上均为演示会话，只展示布局；标题栏可直接切换工作区 / 会话。

**解决什么：**
- 切换会话或工作区要来回拖侧栏——直接在标题栏切换。
- 对比多个会话要不停点击——开成并排标签页。
- 所有会话长得一样、难以区分——给每个会话上底色、对齐消息列。
- 想找回过往消息要翻很久或重新敲——上下箭头逐条步进，一键填回输入框。

#### 功能

- **标题栏导航**：会话名左侧的文件夹图标切换工作区，尾部「…」切换会话，不再来回拉侧栏。
- **标签页**：多个会话并排成标签，可拖动排序、双击/右键操作。
- **会话底色与内容对齐**：给不同会话上不同的底色做区分；消息列可居中或贴左铺满。
- **消息跳转箭头 + 历史消息**：输入框上方一对箭头逐条跳到自己发过的消息，还能列出本会话全部历史消息一键放回输入框。

#### 设置

Settings → Cockpit → **会话导航**，开关即时生效：

![导航设置项](packages/dsh-cockpit-nav/docs/images/settings-zh.png)

| 开关 | 作用 |
| --- | --- |
| 标题栏导航 | 标题栏上的工作区 / 会话快切入口 |
| 标题栏导航悬浮自动展开 | 鼠标悬浮自动展开下拉，移开延时收起；点击可固定 |
| 会话导航箭头 | 输入框上方跳到上一条 / 下一条自己发的消息 |
| 历史消息按钮 | 列出本会话我发过的所有消息，点一条放回输入框 |
| 会话内容对齐 | 消息列与输入框居中，或贴左并铺满右侧 |

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-nav
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

### dsh-cockpit-composer · 任务胶囊与输入框

任务胶囊、队列保险箱、图片草稿保留、输入框材质与官方模型隐藏。

**解决什么：**
- 官方待办散落在输入框上方、容易丢——收进任务胶囊。
- 排队的消息一重启就没了——持久化并恢复队列。
- 未发送的图片和文件切会话或刷新就没了——保留草稿。
- 输入框样式单一、难以区分——可调边框与材质。
- 官方 DeepSeek 模型组挤占选择器——两个开关一键隐藏。

#### 功能预览

![任务胶囊：把官方 todo 收进输入框上方，可展开收起](packages/dsh-cockpit-composer/docs/images/task-capsule.png)

*任务胶囊：把官方 todo 收进输入框上方，可展开收起*

![输入框边框与材质设置](packages/dsh-cockpit-composer/docs/images/bottom-input-zh.png)

*输入框边框与材质设置*

![队列保险箱与会话队列设置](packages/dsh-cockpit-composer/docs/images/session-queue-zh.png)

*队列保险箱与会话队列设置*

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-composer
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

#### 功能

- 任务胶囊：把官方 todo 收进输入框上方，可展开/收起
- 队列保险箱：解决官方消息队列重启即丢失的问题——按会话持久化、可一键放回（详见下方）
- 草稿保留：没发送的**图片和文件**切换会话、刷新页面都不丢（不用重传），中断重启后还能自动修复（详见下方）
- 输入框边框与材质
- 隐藏官方模型：两个开关，把「DeepSeek Account」和「DeepSeek API」两组模型从模型选择器和设置页 Models 隐藏（详见下方）

#### 草稿保留

**保留输入框图片草稿**（设置 → Cockpit → 输入框设定 → *保留输入框图片草稿*）：输入框里还没发送的图片和文件，切到别的会话再切回来、或刷新页面后仍然在，不用重新上传。若应用中断重启后没发出的图片坏了，**中断重启后修复图片草稿** 会自动重新准备，发送不再提示「图片没有上传」。

#### 模型隐藏

在 **设置 → Cockpit → 会话增强 → 模型设定** 里有两个开关（模型选择器里也随之生效）：

- **隐藏官方账号模型** — 隐藏「DeepSeek Account」卡片（官方账号的 DeepSeek-V4.1-Flash / V4-Pro）。
- **隐藏 API 模型** — 隐藏「DeepSeek」卡片（API key 的 DeepSeek-V4.1-Flash / V4-Pro）。

两者都同时作用于模型选择器和设置页 Models，只留你自己的模型。

![在设置 → Cockpit → 模型设定 中隐藏官方两个模型](packages/dsh-cockpit-composer/docs/images/models-zh.png)

*隐藏官方两个模型组（DeepSeek Account / DeepSeek API）*

#### 队列保险箱

**队列持久化**（设置 → Cockpit → 会话队列 → *队列持久化*）按会话保存排队消息快照，解决了之前官方消息队列在重启后丢失的问题。重启后输入框上方会出现 **「N 条排队消息可放回」** 提醒，点它即可放回。

- **放回面板**：逐条 放回 / 删除 / 查看图片 / 展开全文，或 **全部放回**。队列为空时会先确认一次，因为第一条放回后立即开始运行。
- **每条消息按钮**（左 → 右）：
  - 盾牌 — 状态标记「此消息已被保护」（不可点）。
  - 分叉 — 把这条排队消息分叉到新会话（可选自动并排）。
  - 立即运行(▶) — 空闲时立刻开始跑（运行中用 ↑ 插话）。
  - 取回(↺) — 把文字和图片取回输入框并从队列删除，方便改完重发。
  - 拖动把手 — 调整队列顺序。宿主原生按钮（如删除）保持原样。

#### 设置

设置 → Cockpit → **输入框**（任务胶囊、队列持久化、草稿保留、输入框边框/材质、图片位置标记）。
队列按钮：**会话队列** → 取回重编辑 / 立即运行 / 停止后自动发第一条 / 分叉后自动并排。

### dsh-cockpit-rail · 侧栏清轨

侧栏清轨、收起态悬浮浮层与窄轨模式。

**解决什么：**
- 侧栏收起后残留空白、占地方——清轨。
- 切换会话还得重新展开侧栏——悬浮快切浮层。
- 收起后仍然偏宽——更窄的图标轨。

#### 功能预览

![左侧栏：工具栏、导航与轨道设置](packages/dsh-cockpit-rail/docs/images/left-panel-zh.png)

*左侧栏：工具栏、导航与轨道设置*

![右侧栏：展开方式与面板设置](packages/dsh-cockpit-rail/docs/images/right-panel-zh.png)

*右侧栏：展开方式与面板设置*

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-rail
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

#### 功能

- 清轨：侧栏收起后去掉残留空白，保留展开按钮
- 悬浮浮层：悬停展开工作区/会话快切
- 窄轨：收起后图标轨更窄

#### 设置

Settings → Cockpit → **侧边栏**。

### dsh-cockpit-theme · 主题、壁纸与质感

主题色、预设主题、壁纸、质感、特效与滚动条。

**解决什么：**
- 官方主题少、人人一个样——预设主题、品牌套件、壁纸、质感、特效随便挑。
- 想个性化却无处下手——一处上传自己的壁纸、调颜色、质感、材质。

#### 功能预览
##### 主题配色（8 种）
**紫色**

![主题配色 - 紫色](packages/dsh-cockpit-theme/docs/images/color-violet.webp)
**官方蓝**

![主题配色 - 官方蓝](packages/dsh-cockpit-theme/docs/images/color-official.webp)
**青色**

![主题配色 - 青色](packages/dsh-cockpit-theme/docs/images/color-cyan.webp)
**青绿**

![主题配色 - 青绿](packages/dsh-cockpit-theme/docs/images/color-teal.webp)
**琥珀橙**

![主题配色 - 琥珀橙](packages/dsh-cockpit-theme/docs/images/color-amber.webp)
**红色**

![主题配色 - 红色](packages/dsh-cockpit-theme/docs/images/color-red.webp)
**玫红**

![主题配色 - 玫红](packages/dsh-cockpit-theme/docs/images/color-rose.webp)
**粉色**

![主题配色 - 粉色](packages/dsh-cockpit-theme/docs/images/color-pink.webp)

##### 品牌套装（8 种，配色 + 标志性底色联动，深/浅色各一套）
**Ubuntu**
浅色 / 深色：

![品牌套装 - Ubuntu（浅色）](packages/dsh-cockpit-theme/docs/images/distro-ubuntu.webp)

![品牌套装 - Ubuntu（深色）](packages/dsh-cockpit-theme/docs/images/distro-ubuntu-dark.webp)
**Arch**
浅色 / 深色：

![品牌套装 - Arch（浅色）](packages/dsh-cockpit-theme/docs/images/distro-arch.webp)

![品牌套装 - Arch（深色）](packages/dsh-cockpit-theme/docs/images/distro-arch-dark.webp)
**Debian**
浅色 / 深色：

![品牌套装 - Debian（浅色）](packages/dsh-cockpit-theme/docs/images/distro-debian.webp)

![品牌套装 - Debian（深色）](packages/dsh-cockpit-theme/docs/images/distro-debian-dark.webp)
**Fedora**
浅色 / 深色：

![品牌套装 - Fedora（浅色）](packages/dsh-cockpit-theme/docs/images/distro-fedora.webp)

![品牌套装 - Fedora（深色）](packages/dsh-cockpit-theme/docs/images/distro-fedora-dark.webp)
**Mint**
浅色 / 深色：

![品牌套装 - Mint（浅色）](packages/dsh-cockpit-theme/docs/images/distro-mint.webp)

![品牌套装 - Mint（深色）](packages/dsh-cockpit-theme/docs/images/distro-mint-dark.webp)
**openSUSE**
浅色 / 深色：

![品牌套装 - openSUSE（浅色）](packages/dsh-cockpit-theme/docs/images/distro-opensuse.webp)

![品牌套装 - openSUSE（深色）](packages/dsh-cockpit-theme/docs/images/distro-opensuse-dark.webp)
**Manjaro**
浅色 / 深色：

![品牌套装 - Manjaro（浅色）](packages/dsh-cockpit-theme/docs/images/distro-manjaro.webp)

![品牌套装 - Manjaro（深色）](packages/dsh-cockpit-theme/docs/images/distro-manjaro-dark.webp)
**KDE Plasma**
浅色 / 深色：

![品牌套装 - KDE Plasma（浅色）](packages/dsh-cockpit-theme/docs/images/distro-kde.webp)

![品牌套装 - KDE Plasma（深色）](packages/dsh-cockpit-theme/docs/images/distro-kde-dark.webp)

##### 渐变壁纸（6 种，深/浅色各一套）
**极光**
浅色 / 深色：

![渐变壁纸 - 极光（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-aurora.webp)

![渐变壁纸 - 极光（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-aurora-dark.webp)
**日落**
浅色 / 深色：

![渐变壁纸 - 日落（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-sunset.webp)

![渐变壁纸 - 日落（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-sunset-dark.webp)
**海洋**
浅色 / 深色：

![渐变壁纸 - 海洋（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-ocean.webp)

![渐变壁纸 - 海洋（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-ocean-dark.webp)
**森林**
浅色 / 深色：

![渐变壁纸 - 森林（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-forest.webp)

![渐变壁纸 - 森林（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-forest-dark.webp)
**午夜**
浅色 / 深色：

![渐变壁纸 - 午夜（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-midnight.webp)

![渐变壁纸 - 午夜（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-midnight-dark.webp)
**蜜桃**
浅色 / 深色：

![渐变壁纸 - 蜜桃（浅色）](packages/dsh-cockpit-theme/docs/images/wallpaper-peach.webp)

![渐变壁纸 - 蜜桃（深色）](packages/dsh-cockpit-theme/docs/images/wallpaper-peach-dark.webp)

##### 静态壁纸（内置风景图，也可上传自己的图片）
**松林迷雾**

![静态壁纸 - 松林迷雾](packages/dsh-cockpit-theme/docs/images/static-pines.webp)
**深海潮汐**

![静态壁纸 - 深海潮汐](packages/dsh-cockpit-theme/docs/images/static-deep-tide.webp)

##### 点阵壁纸（3 种，间距/浓度可调）
**点阵·炭黑**

![点阵壁纸 - 点阵·炭黑](packages/dsh-cockpit-theme/docs/images/grid-dots-charcoal.webp)
**点阵·雾白**

![点阵壁纸 - 点阵·雾白](packages/dsh-cockpit-theme/docs/images/grid-dots-mist.webp)
**点阵·主题色**

![点阵壁纸 - 点阵·主题色](packages/dsh-cockpit-theme/docs/images/grid-dots-accent.webp)

##### 像素壁纸（6 种，深/浅色各一套底图）
**松林迷雾**
浅色 / 深色：

![像素壁纸 - 松林迷雾（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-pines.webp)

![像素壁纸 - 松林迷雾（深色）](packages/dsh-cockpit-theme/docs/images/pixel-pines-dark.webp)
**靛蓝星落**
浅色 / 深色：

![像素壁纸 - 靛蓝星落（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-starfall.webp)

![像素壁纸 - 靛蓝星落（深色）](packages/dsh-cockpit-theme/docs/images/pixel-starfall-dark.webp)
**紫罗兰山脊**
浅色 / 深色：

![像素壁纸 - 紫罗兰山脊（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-ridges.webp)

![像素壁纸 - 紫罗兰山脊（深色）](packages/dsh-cockpit-theme/docs/images/pixel-ridges-dark.webp)
**琥珀沙丘**
浅色 / 深色：

![像素壁纸 - 琥珀沙丘（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-dunes.webp)

![像素壁纸 - 琥珀沙丘（深色）](packages/dsh-cockpit-theme/docs/images/pixel-dunes-dark.webp)
**苔原萤火**
浅色 / 深色：

![像素壁纸 - 苔原萤火（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-fireflies.webp)

![像素壁纸 - 苔原萤火（深色）](packages/dsh-cockpit-theme/docs/images/pixel-fireflies-dark.webp)
**深海潮汐**
浅色 / 深色：

![像素壁纸 - 深海潮汐（浅色）](packages/dsh-cockpit-theme/docs/images/pixel-tide.webp)

![像素壁纸 - 深海潮汐（深色）](packages/dsh-cockpit-theme/docs/images/pixel-tide-dark.webp)

> 动态壁纸（视频/GIF）与自定义图片为用户本地上传，无内置预设图；上传后在「壁纸设置」中即时预览。

##### 个人上传壁纸（静态图片，上传后在「壁纸设置」即时预览）
**乡野场景**

![个人壁纸作为背景效果 - 乡野场景](packages/dsh-cockpit-theme/docs/images/effect-uploaded-countryside.webp)
**伦敦地标**

![个人壁纸作为背景效果 - 伦敦地标](packages/dsh-cockpit-theme/docs/images/effect-uploaded-london.webp)
**古村落**

![个人壁纸作为背景效果 - 古村落](packages/dsh-cockpit-theme/docs/images/effect-uploaded-village.webp)
**晴空仰视**

![个人壁纸作为背景效果 - 晴空仰视](packages/dsh-cockpit-theme/docs/images/effect-uploaded-sky.webp)
**山林**

![个人壁纸作为背景效果 - 山林](packages/dsh-cockpit-theme/docs/images/effect-uploaded-mountain.webp)
**城市夜景**

![个人壁纸作为背景效果 - 城市夜景](packages/dsh-cockpit-theme/docs/images/effect-uploaded-citynight.webp)
**小船森林**

![个人壁纸作为背景效果 - 小船森林](packages/dsh-cockpit-theme/docs/images/effect-uploaded-boat.webp)
**大树仰拍**

![个人壁纸作为背景效果 - 大树仰拍](packages/dsh-cockpit-theme/docs/images/effect-uploaded-forest.webp)
**川西山峰**

![个人壁纸作为背景效果 - 川西山峰](packages/dsh-cockpit-theme/docs/images/effect-uploaded-peaknight.webp)
**林间放牧**

![个人壁纸作为背景效果 - 林间放牧](packages/dsh-cockpit-theme/docs/images/effect-uploaded-cattle.webp)

> 以上为壁纸应用后的实际界面效果（含文字对比度守卫）。动态壁纸（视频/GIF）同样支持上传，在「壁纸设置」中即时预览。

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-theme
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

#### 功能

- 主题色与预设主题
- 壁纸：静态图片、视频、渐变
- 质感：颗粒、纸张、细沙、方格、拉丝、点阵
- 特效：发光、点阵；底衬墨色
- 材质库：气泡、头像、边框

#### 设置

Settings → Cockpit → **主题外观**。

### dsh-cockpit-search · 搜索与引用

会话内搜索、工作区内容搜索、文件名搜索与划选引用。

**解决什么：**
- 找往期消息要一直翻——会话内搜索高亮并跳转。
- 内容散落在很多会话里——Ctrl+H 全工作区搜索、右栏预览。
- 想按文件名找却很难——双击 Shift 搜索文件名，划选还能预览引用。

#### 功能预览

![工作区内容搜索与会话内搜索设置](packages/dsh-cockpit-search/docs/images/search-zh.png)

*工作区内容搜索与会话内搜索设置*

![搜索引用与划选引用设置](packages/dsh-cockpit-search/docs/images/quotes-zh.png)

*搜索引用与划选引用设置*

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-search
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

#### 功能

- 会话内搜索：高亮并跳转匹配
- 工作区内容搜索：Ctrl+H 跨会话搜索，结果在右栏预览
- 双击 Shift：按文件名搜索
- 预览划选引用

#### 设置

Settings → Cockpit → **搜索与引用**。

### dsh-cockpit-autoresume · 自动继续

会话中断后自动继续。

**解决什么：**
- 重启后原本在跑的会话就断了——在恢复窗口内自动继续。
- 被限流或配额打断——自动等待并重试。
- 异常结束（报错、崩溃）让会话卡住——自动补一条「继续」。

#### 功能预览

![会话保护与自动继续设置](packages/dsh-cockpit-autoresume/docs/images/session-protection-zh.png)

*会话保护与自动继续设置*

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-autoresume
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

#### 功能

- **重启自动继续** — DSH 重启后，之前仍在运行的会话会自动接着跑。只在启动后的恢复窗口内、且每次启动最多恢复固定数量（默认：恢复窗口 15 分钟、单次启动最多 8 个会话），避免崩溃循环时一次性拉起太多。
- **限流自动继续** — 运行被服务商限流/额度中断时，自动等待并重试，最多若干次（默认：尝试 3 次、等待 15 分钟）。此路径只补发一条「继续」消息，不重放排队消息。
- **异常自动继续** — 运行异常结束（报错、崩溃、意外中断）时补发「继续」消息，让它接着完成；同样只补「继续」，不重放队列。
- **可配置重试次数与时间窗口** — 以上阈值（恢复窗口、单次启动会话数、限流尝试次数、默认等待）均可在「会话保护」面板调整。

#### 设置

Settings → Cockpit → **会话增强** → **会话保护**

### dsh-cockpit-core · 公共底座

Cockpit 系列的公共底座：主题 token、对比度守卫、设置页框架、i18n、RPC 与状态同步。

**解决什么：**
- 各功能包各自维护主题 token、对比度守卫、i18n 会不一致——公共底座统一。
- 手动装底座麻烦——功能包自动带上 core，无需手动安装。

#### 功能预览

![Cockpit 套件信息与版本](packages/dsh-cockpit-core/docs/images/settings-zh.png)

*Cockpit 套件信息与版本*

**并排会话**（主会话 + 最多右侧两个会话）：同一窗口左右分栏对照会话，互不打扰；把会话拖到右侧即开一列，列宽自动均分，刷新 / 重启后仍保留。

![两个会话并排](packages/dsh-cockpit-core/docs/images/overview-2.png)

![三个会话同屏](packages/dsh-cockpit-core/docs/images/overview-3.png)

#### 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-core
```

#### 提供的能力

- 主题 token 与对比度守卫
- 玻璃/质感表面名单
- 设置页框架（cockpitExtensions）
- 多语言文案（中文/英文）
- 宿主 RPC 与状态同步

#### 说明

除上面的「并排会话」外，这个包没有独立设置界面，通常由 `dsh-cockpit-nav` 等功能包自动安装，不需要手动装。

### 兼容性

- DSH: `>=0.2.0-rc.2`
- Node: `>=20`
- 平台: Web

### 开发

```bash
pnpm install
pnpm -r build
```

### 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。详见 [LICENSE](./LICENSE)。

