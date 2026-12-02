# DSH Cockpit Composer

任务胶囊、队列保险箱、草稿保留与输入框材质。

## 功能预览

![任务胶囊：把官方 todo 收进输入框上方，可展开收起](docs/images/task-capsule.png)

*任务胶囊：把官方 todo 收进输入框上方，可展开收起*

![输入框边框与材质设置](docs/images/bottom-input.png)

*输入框边框与材质设置*

![输入框材质：色彩玻璃（跟随全局主题）](docs/images/material-follow.png)

*输入框材质：色彩玻璃（跟随全局主题）*

![输入框材质：棱镜网格](docs/images/material-prism.png)

*输入框材质：棱镜网格*

![输入框多图预览：点开输入框图片，查看器底部带缩略图预览条](docs/images/lightbox-multi.png)

*输入框多图预览：点开图片进入查看器，底部缩略图条可左右切换*

![队列保险箱与会话队列设置](docs/images/session-queue.png)

*队列保险箱与会话队列设置*

## 安装

```bash
dsh plugin --profile <profile> add dsh-cockpit-composer
```

会自动安装并激活公共底座 `dsh-cockpit-core`，无需单独安装。

## 功能

- 任务胶囊：把官方 todo 收进输入框上方，可展开/收起
- 队列保险箱：排队消息持久化，重启后可取回
- 草稿保留：切换会话不丢输入内容
- 输入框边框与材质、模型选择隐藏

## 设置

Settings → Cockpit → **Input box**。

## 兼容性

- DSH: `>=0.2.0-rc.2 <0.3.0`
- Node: `>=20`
- 平台: Web

## 许可证

本项目采用 **MIT + Commons Clause**：可以免费使用、修改、分发，包括在公司内部使用；
但**不得转售**本软件或其修改版，也不得将其作为收费产品/服务提供。

如需转售授权或商业合作，请通过邮件 hellocta@foxmail.com 联系作者。
详见 [LICENSE](./LICENSE)。
