# DSH Cockpit Theme

主题色、预设主题、壁纸、质感、特效与滚动条。

## 功能预览

**预设颜色**（一键换主色，深浅主题自动适配）

![预设颜色 - 紫色](docs/images/color-violet.png)

![预设颜色 - 青色](docs/images/color-cyan.png)

**渐变壁纸**（极光 / 海洋 / 日落，可调浓度与模糊）

![渐变壁纸 - 极光](docs/images/wallpaper-aurora.png)

![渐变壁纸 - 海洋](docs/images/wallpaper-ocean.png)

**格子风格壁纸**（点阵 / 像素网格，可调间距与浓度）

![格子壁纸 - 雾点](docs/images/grid-mist.png)

**静态壁纸**（内置风景图，也可上传自己的图）

![静态壁纸 - 松林](docs/images/static-pines.png)

![静态壁纸 - 深潮](docs/images/static-deep-tide.png)

**发行版主题**（跟随系统的发行版配色）

![发行版主题 - Debian](docs/images/distro-debian.png)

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
