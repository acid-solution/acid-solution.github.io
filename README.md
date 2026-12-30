# 酸溶液

个人博客，地址是 <https://acid-solution.github.io>。基于 [Astro](https://astro.build) 和 [Fuwari](https://github.com/saicaca/fuwari) 主题，推送到 `main` 后由 GitHub Actions 自动部署。根目录的 `LICENSE` 是 Fuwari 的 MIT 许可声明，沿用主题代码需要保留它。

2026 年 12 月从 Jekyll（Chirpy 主题）迁移过来，全部 32 篇文章的地址保持不变。

## 环境

- Node.js 22 或更高
- pnpm（项目锁定 9.x）。没有全局安装的话，可以用 Node 自带的 corepack：`corepack pnpm install`
- Python 3（可选，只用于两个写文章的辅助脚本）

```sh
corepack pnpm install        # 安装依赖
corepack pnpm dev            # 本地预览 http://localhost:4321，保存后自动刷新
corepack pnpm build          # 完整构建到 dist/，并检查每篇文章都有正文
corepack pnpm preview        # 预览构建结果
```

已经全局安装了 pnpm 的话，把 `corepack pnpm` 换成 `pnpm` 即可。

## 写文章

文章放在 `src/content/posts/`，**文件名就是文章地址**：`hello-world.md` 对应 `/posts/hello-world/`（Astro 会把地址转成小写）。

```markdown
---
title: 文章标题
published: 2026-12-06
description: 一两句话的摘要，显示在列表和搜索结果里
tags: [Go, 面试]
category: 周报
---

正文
```

| 字段 | 说明 |
| --- | --- |
| `title`、`published` | 必填。缺了任何一个，整站构建会失败 |
| `description` | 可选。不写时自动取正文第一段 |
| `tags` | 可选，列表。点击标签会跳到归档页筛选 |
| `category` | 可选。首页的分栏和侧栏按它归类 |
| `updated` | 可选。写了会在文章页显示“更新于” |
| `draft` | 可选，`true` 时线上不发布，本地预览仍然可见 |
| `slug` | 可选，用来固定地址。只在地址不能由文件名直接得到时才需要 |

写作时注意：

- 图片和下载文件放在 `public/` 下，用以 `/` 开头的路径引用，例如 `![说明](/assets/img/xxx.png)`。
- 链接其他文章直接写地址：`[标题](/posts/文件名/)`。
- 代码块要显示文件名时写成 <code>```go title="main.go"</code>，引号用英文半角。
- 行内公式用 `$...$`，由 KaTeX 渲染。
- 加粗和删除线可以紧贴中文标点写，例如 `**名词（English）**说明`、`~~“旧说法”~~已经过时`。

两个辅助脚本（在仓库根目录运行）：

- `python 新建笔记.py`：按提示生成一篇新文章。
- `python 新建笔记的检查.py`：检查最近修改的文章，也可以在后面指定文件。它会核对站内链接和图片是否真实存在。

VS Code 里对应的任务是“Start dev server”“Build site”“Check latest post”。

主题自带的 `corepack pnpm new-post <文件名>` 也还在，它只会用文件名当标题生成一个空文章，分类、标签都要自己补。

## 写随记

「随记」（`/notes/`）不进文章归档。在 `src/data/notes/` 里打开当月的 Markdown 文件（例如 `2026-12.md`），往最下面加一条：

```markdown
## 2026-12-19 19

在这里写一两句话。
```

标题行用北京时间，24 小时制，写到小时即可。跨月时新建 `YYYY-MM.md`；补记过去的事写到对应月份。正文按纯文本展示，保留换行，不用填标题、分类或标签。页面按时间倒序，同一小时内后追加的排在前面。提交到 `main` 后走和文章一样的 Pages 部署；仓库和页面都是公开的。

## 改站点

几乎都在 `src/config.ts`：站点标题和描述、导航栏、头像和社交链接、个人卡片里的简介、favicon、评论设置。

- 配色是固定的“酸液实验室”（酸绿 × 青色，底纹是六边形网格）。想调整就改 `src/styles/variables.styl` 里的颜色；每个分类一种颜色，五个颜色在 `src/styles/acid.css`，哪个分类用哪个在 `src/utils/tones.ts` 的 `CATEGORY_TONES` 里按顺序排着，标签的颜色由标签名算出来。
- 首页的分栏顺序在 `src/pages/index.astro` 顶部的 `homeSections`。
- 评论用的是 giscus，组件是 `src/components/Comments.astro`。评论按**页面标题**关联，所以 `src/layouts/Layout.astro` 里标题的分隔符要保持 ` | `。
- 追番页显示的是 Bangumi 上 `1175001` 这个账号的动画收藏，每天自动同步一次。要换账号，改 `scripts/fetch-bangumi.mjs` 顶部的 `USER`。
- 歌单页显示的是网易云音乐歌单 `867609124`，同样每天自动同步。要换歌单，改 `scripts/fetch-music.mjs` 顶部的 `PLAYLISTS`；换播放时用的解析服务，改同一个文件里的 `METING_API`，然后重新同步一次。
- “每月计划”页（`/plans/`）的内容在 `src/content/plans/`，每个月一个 `YYYY-MM.md` 文件；支持随记管理 Android 应用的每月计划功能，记录长期方向、月度文字记录、各方向的可选月末自评和整月总评，不设置任务完成状态或数字进度。写法见 `2026-12.md`。
- 侧栏个人卡片下面的“本站已被访问 N 次”来自不蒜子（busuanzi.ibruce.info），一个免费的公开计数服务，按站点累计访问次数：每打开一个页面记一次，站内跳转也各记一次。页面只向它请求一个数字，不运行它的脚本，也只告诉它站点的来源，不带具体页面的地址。本地预览时显示的数字不作数，因为所有人在本地用的都是同一个来源（`127.0.0.1`）。它连不上的时候这一行不显示，其余不受影响。代码在 `src/utils/visits.ts`；不想要了，删掉 `src/components/widget/Profile.astro` 里带 `data-visits` 的那一行和文件底部的 `<script>`。
- 部署在 `.github/workflows/pages-deploy.yml`，仓库的 Pages 设置需要是“GitHub Actions”。

## 九处和上游模板不同的地方

这个主题有九处和上游模板不同，升级 Fuwari 或 Astro 时留意不要被覆盖：

1. `scripts/astro.mjs` 是 Astro 命令的入口。Astro 5.13 自带的启动文件在 Node 22.23 上会报 `ERR_REQUIRE_CYCLE_MODULE`，直接加载它内部的 CLI 模块可以绕开，不需要改依赖或 Node 版本。`package.json` 里的命令都走这个文件。
2. 样式通过 `src/styles/global.css` 显式引入。上游模板的样式是靠一个“匹配项目里所有文件”的 glob 被顺带引入的，每个文件各自编译，构建会随机失败在“`link` 类不存在”上。现在它们合并成一个编译单元，`scripts/check-build.mjs` 还会在构建后确认每篇文章都有正文：Astro 5.13 遇到渲染失败的文章时不会让构建失败，而是发布一篇空文章。
3. 中文里紧贴标点的加粗和删除线，靠 `astro.config.mjs` 里的两个插件：`remark-cjk-friendly` 和 `remark-cjk-friendly-gfm-strikethrough`。按 CommonMark 的规则，`**` 内侧是标点、外侧是汉字时不算闭合，`**名词（English）**说明` 会原样显示出星号（旧站用的 kramdown 没有这条限制，迁移时有一篇文章的 11 处加粗因此失效）。这两个插件放宽了这一条，只影响中文、日文、韩文。它们要挂在纯 JavaScript 的解析器上，而 Astro 6.4 起默认改用 Rust 实现（Sätteri），升级到那个版本后要继续使用 `@astrojs/markdown-remark`，否则加粗会失效但不报错。`scripts/check-build.mjs` 发现正文里残留 `**` 时会给出提醒。
4. 动效集中在 `src/styles/motion.css` 和 `src/utils/motion.ts`，上游模板没有这两个文件。它们负责：切换主题时新颜色从被点的按钮扩散成一个圆（用浏览器的 View Transitions，不支持时直接切换）、首页标题和最新卡片依次入场、首页各分栏和归档列表滚动到时浮现、文章页顶部的阅读进度条。总开关是系统的“减少动态效果”，开着时这些一律不播放。参与入场的元素靠标记：首页 `src/pages/index.astro` 里首屏的用 `.motion-rise`，首屏以下的用 `data-reveal`；归档列表 `src/components/ArchivePanel.svelte` 的每一行带 `data-reveal`。进度条 `#reading-progress` 放在 `src/layouts/Layout.astro` 的页面容器外面，因为容器做动画时带 transform，会把 `position: fixed` 的元素锚在容器里。
5. 追番页（`src/pages/bangumi.astro`）、歌单页（`src/pages/music.astro`）和它们的同步工作流，上游没有。访客的浏览器不会去连 bgm.tv：这个域名和它的图片服务器在国内部分网络下不通，所以数据和封面都先存进仓库。`.github/workflows/data-sync.yml` 每天北京时间 05:40 运行 `scripts/fetch-bangumi.mjs`（收藏列表写进 `src/data/bangumi.json`，封面缩小后放进 `public/bangumi/`）和 `scripts/fetch-music.mjs`（网易云音乐歌单写进 `src/data/music.json`，封面放进 `public/music/`，歌词放进 `public/music/lyrics/`）；有变化就提交并重新部署，也可以在 Actions 页面手动运行。两个脚本都要等列表全部取到才开始写文件，失败的一次不会动上一次的数据。追番每个标签最多保存 100 部（搁置、抛弃各 50 部），超出时页面上会注明。
6. 播放器（`src/components/music/GlobalPlayer.svelte`、`src/components/music/MusicPage.svelte`，状态在 `src/utils/player.svelte.ts`），上游没有。整站只有一个 `<audio>` 元素，挂在 `src/layouts/Layout.astro` 里页面容器的外面，所以站内跳转时歌不会断：在歌单页以外的页面，它是右下角的悬浮播放器；在歌单页里，歌曲信息和滚动歌词由页面自己显示。歌曲列表、封面和歌词都是仓库里的静态文件，只有音频的地址不保存：解析服务给出的链接几个小时后就失效，所以每次播放时才向它要。因此播放依赖 `scripts/fetch-music.mjs` 里的 `METING_API` 在线；连续三首取不到就停下并给出提示。
7. 上游的“关于”页去掉了，换成“每月计划”页（`/plans/`，内容在 `src/content/plans/`，卡片在 `src/components/plans/PlanPanel.astro`）。一期一个文件：文件名是这一期的地址（`2026-12.md` 对应 `/plans/2026-12/`），也决定先后，排在最后的那个文件显示在 `/plans/`，其余各在自己的地址下，页面上可以切换。期内改当前文件就行；新月份创建相应的 `YYYY-MM.md` 文件，按月记录各方向，月末可补写每个方向的自评和整月总评，旧文件原样留作往期。升级时不要把导航里的“关于”加回来：`src/constants/link-presets.ts` 里的 `LinkPreset.About` 仍然指向已经不存在的 `/about/`。
8. 配色是“酸液实验室”（酸绿 × 青色），不是上游默认的“由一个色相推出全部颜色”。色板分两个文件：`src/styles/variables.styl` 是 Fuwari 原有的那些变量，浅色、深色各一个值；`src/styles/acid.css` 是上游没有的，放着页面底纹、渐变色、卡片的描边和阴影，以及每个分类一种颜色的那五个颜色（`--tone-1` 到 `--tone-5`）。哪个分类、哪个标签用哪个颜色由 `src/utils/tones.ts` 决定：分类按 `CATEGORY_TONES` 里的顺序，标签按名字算出来，所以同一个标签在哪里都是同一个颜色，相邻的两个不会撞色。它在元素上设置 `--tone`，样式里写 `var(--tone)`。用到它的地方是首页的各个分栏和最新文章卡片（`src/pages/index.astro`）、侧栏的分类和标签（`ButtonLink.astro`、`ButtonTag.astro`）、文章页的分类和标签（`PostMeta.astro`）。上游给访客的主题色选择器关掉了（`src/config.ts` 里的 `themeColor.fixed`）：这套配色不是由一个色相推出来的，调色相只会改动几处接近灰色的地方。升级时还有几处上游也有、这里改过的样式会被覆盖回去：`main.css` 里的 `.card-base`（多了描边和阴影），`markdown.css` 里的小节标题、引用块和表格，`expressive-code.css` 里代码块的描边，以及 `Profile.astro`（头像的渐变环）、`WidgetLayout.astro`（标题的渐变竖条）和文章页标题旁的竖条（`src/pages/posts/[...slug].astro`）。
9. 访问次数（`src/utils/visits.ts`，显示在 `src/components/widget/Profile.astro` 的链接下面），上游没有。数字来自不蒜子，一个第三方服务：页面每请求一次它就记一次访问，站内跳转靠 swup 的 `page:view` 事件再请求一次。拿到数字之前那一行是隐藏的。
