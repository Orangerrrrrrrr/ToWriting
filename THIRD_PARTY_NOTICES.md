# 第三方组件、素材与字体声明（Third-Party Notices）

ToWriting 本体代码以 **MIT License** 发布（详见 [LICENSE](LICENSE)）。仓库中包含或依赖的第三方开源组件、视觉素材及字体如下：

## 1. 开源软件依赖

- **React / React DOM**（MIT License）
- **CodeMirror 6**（`@codemirror/commands`, `@codemirror/lang-markdown`, `@codemirror/language`, `@codemirror/state`, `@codemirror/view` · MIT License）
- **Lucide Icons**（`lucide-react` · ISC License）
- **Model Context Protocol SDK**（`@modelcontextprotocol/sdk` · MIT License）
- **Zod**（MIT License）
- **Mammoth**（BSD-2-Clause License）
- **Vite / TypeScript**（MIT / Apache-2.0 License）

完整依赖授权以各自 `node_modules` 包内 `LICENSE` 为准。

## 2. 内置视觉素材（`data/materials/common/`）

- `line-*.svg`、`bracket-*.svg`、`div-*.svg` 等透明线条、包围装饰、分割符与印章：ToWriting 原创绘制，遵循本仓库 MIT License。
- `fluent-*.svg` 表情贴纸：精选自 [microsoft/fluentui-emoji](https://github.com/microsoft/fluentui-emoji)（Flat SVG），遵循 **MIT License**。

详见 [data/materials/common/CREDITS.md](data/materials/common/CREDITS.md)。

## 3. 内置海报工坊字体（`data/fonts/`，共 10 款，总计 16.07 MB，单文件最大 3.79 MB）

下列字体仅用于本地海报 / 艺术字工坊 Canvas 渲染导出 PNG，不会注入公众号正文 HTML。**提示**：部分“免费商用”中文字体允许用于设计作品，但对其原始字体文件进行开源仓库再分发的条款可能存在差异。如你是权利方并对本仓库打包分发有异议，请通过 [GitHub Issues](https://github.com/Orangerrrrrrrr/ToWriting/issues) 联系我们，我们将第一时间移除或替换。

| 文件名 | 大小 | 字体名称 / 来源说明 | 二次分发核查状态 |
| :--- | ---: | :--- | :--- |
| `chill-longzang.otf` | 3.68 MB | 龙藏体（Long Cang Project Authors / Google Fonts） | 内嵌 `Copyright 2018 The LongCang Project Authors`，通常按 SIL OFL 1.1 分发，建议发布前复核上游仓库 |
| `basteleur-bold.ttf` | 0.15 MB | Basteleur Bold（Velvetyne Type Foundry） | 文件内嵌 OFL 标识，建议保留上游版权信息 |
| `bungee.ttf` | 0.11 MB | Bungee（Google Fonts） | 开源字体（SIL OFL 1.1），未内嵌完整协议文本 |
| `caveat-bold.ttf` | 0.29 MB | Caveat Bold（Google Fonts） | 开源字体（SIL OFL 1.1），未内嵌完整协议文本 |
| `space-grotesk-bold.ttf` | 0.11 MB | Space Grotesk Bold（Google Fonts） | 开源字体（SIL OFL 1.1），未内嵌完整协议文本 |
| `tektur-bold.ttf` | 0.07 MB | Tektur Bold（Google Fonts） | 开源字体（SIL OFL 1.1），未内嵌完整协议文本 |
| `pangmen-title.ttf` | 2.92 MB | 庞门正道标题体（官方声明免费商用） | 文件内嵌 `OFL` 字样，但原始字体包再分发条款需以上游最新声明为准 |
| `zcool-kuaile.ttf` | 1.59 MB | 站酷快乐体（ZCOOL / Google Fonts 收录） | 文件内嵌 `Copyright LuiBingKe 2016`，Google Fonts 收录版为 SIL OFL 1.1 |
| `muyao-hand.ttf` | 3.34 MB | 沐瑶软笔手写体（官方声明免费商用） | 文件未内嵌协议文本，**再分发授权待作者/上游确认** |
| `zcool-wenyi.ttf` | 3.79 MB | 站酷文艺体（ZCOOL） | 文件内嵌 `Copyright (c) 2018 by zcool. All rights reserved.` 及 `OFL` 字样，**原文件二次分发条款需以上游最新声明为准** |

> 若后续需要严格仅含 SIL OFL 1.1 明确授权字体的精简发行包，或将中文字体改为按需下载，请留意仓库后续版本。
