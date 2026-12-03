# DSH Cockpit Theme

主题色、预设主题、壁纸、质感、特效与滚动条。

## 功能预览
### 主题配色（8 种）
**紫色**

![主题配色 - 紫色](docs/images/color-violet.png)
**官方蓝**

![主题配色 - 官方蓝](docs/images/color-official.png)
**青色**

![主题配色 - 青色](docs/images/color-cyan.png)
**青绿**

![主题配色 - 青绿](docs/images/color-teal.png)
**琥珀橙**

![主题配色 - 琥珀橙](docs/images/color-amber.png)
**红色**

![主题配色 - 红色](docs/images/color-red.png)
**玫红**

![主题配色 - 玫红](docs/images/color-rose.png)
**粉色**

![主题配色 - 粉色](docs/images/color-pink.png)

### 品牌套装（8 种，配色 + 标志性底色联动）
**Ubuntu**

![品牌套装 - Ubuntu](docs/images/distro-ubuntu.png)
**Arch**

![品牌套装 - Arch](docs/images/distro-arch.png)
**Debian**

![品牌套装 - Debian](docs/images/distro-debian.png)
**Fedora**

![品牌套装 - Fedora](docs/images/distro-fedora.png)
**Mint**

![品牌套装 - Mint](docs/images/distro-mint.png)
**openSUSE**

![品牌套装 - openSUSE](docs/images/distro-opensuse.png)
**Manjaro**

![品牌套装 - Manjaro](docs/images/distro-manjaro.png)
**KDE Plasma**

![品牌套装 - KDE Plasma](docs/images/distro-kde.png)

### 渐变壁纸（6 种）
**极光**

![渐变壁纸 - 极光](docs/images/wallpaper-aurora.png)
**日落**

![渐变壁纸 - 日落](docs/images/wallpaper-sunset.png)
**海洋**

![渐变壁纸 - 海洋](docs/images/wallpaper-ocean.png)
**森林**

![渐变壁纸 - 森林](docs/images/wallpaper-forest.png)
**午夜**

![渐变壁纸 - 午夜](docs/images/wallpaper-midnight.png)
**蜜桃**

![渐变壁纸 - 蜜桃](docs/images/wallpaper-peach.png)

### 点阵壁纸（3 种，间距/浓度可调）
**点阵·炭黑**

![点阵壁纸 - 点阵·炭黑](docs/images/grid-dots-charcoal.png)
**点阵·雾白**

![点阵壁纸 - 点阵·雾白](docs/images/grid-dots-mist.png)
**点阵·主题色**

![点阵壁纸 - 点阵·主题色](docs/images/grid-dots-accent.png)

### 像素壁纸（6 种，深/浅色各一套底图）
**松林迷雾**
浅色 / 深色：

![像素壁纸 - 松林迷雾（浅色）](docs/images/pixel-pines.png)

![像素壁纸 - 松林迷雾（深色）](docs/images/pixel-pines-dark.png)
**靛蓝星落**
浅色 / 深色：

![像素壁纸 - 靛蓝星落（浅色）](docs/images/pixel-starfall.png)

![像素壁纸 - 靛蓝星落（深色）](docs/images/pixel-starfall-dark.png)
**紫罗兰山脊**
浅色 / 深色：

![像素壁纸 - 紫罗兰山脊（浅色）](docs/images/pixel-ridges.png)

![像素壁纸 - 紫罗兰山脊（深色）](docs/images/pixel-ridges-dark.png)
**琥珀沙丘**
浅色 / 深色：

![像素壁纸 - 琥珀沙丘（浅色）](docs/images/pixel-dunes.png)

![像素壁纸 - 琥珀沙丘（深色）](docs/images/pixel-dunes-dark.png)
**苔原萤火**
浅色 / 深色：

![像素壁纸 - 苔原萤火（浅色）](docs/images/pixel-fireflies.png)

![像素壁纸 - 苔原萤火（深色）](docs/images/pixel-fireflies-dark.png)
**深海潮汐**
浅色 / 深色：

![像素壁纸 - 深海潮汐（浅色）](docs/images/pixel-tide.png)

![像素壁纸 - 深海潮汐（深色）](docs/images/pixel-tide-dark.png)

> 动态壁纸（视频/GIF）与自定义图片为用户本地上传，无内置预设图；上传后在「壁纸设置」中即时预览。

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-theme
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

## 功能

- 主题色与预设主题
- 壁纸：静态图片、视频、渐变
- 质感：颗粒、纸张、细沙、方格、拉丝、点阵
- 特效：发光、点阵；底衬墨色
- 材质库：气泡、头像、边框

## 设置

Settings → Cockpit → **Appearance**。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
