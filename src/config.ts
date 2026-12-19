import type {
	CommentConfig,
	ExpressiveCodeConfig,
	LicenseConfig,
	NavBarConfig,
	ProfileConfig,
	SiteConfig,
} from "./types/config";
import { LinkPreset } from "./types/config";

export const siteConfig: SiteConfig = {
	title: "酸溶液",
	subtitle: "记录灵感",
	description: "记录周报、技术学习、算法题解、科研探索和求职复盘。",
	lang: "zh_CN",
	themeColor: {
		hue: 165, // 只还用在中性的分隔线和几个接近灰色的地方。强调色是写死的酸绿和青色，见 src/styles/acid.css
		fixed: true, // 隐藏访客的主题色选择器：这套配色是两种颜色配出来的，调一个色相没有意义
	},
	banner: {
		enable: false,
		src: "", // 相对 /src 目录；以 '/' 开头时相对 /public 目录
		position: "center", // 等同于 object-position，只支持 'top'、'center'、'bottom'
		credit: {
			enable: false, // 是否显示横幅图片的出处文字
			text: "",
			url: "",
		},
	},
	toc: {
		enable: true, // 在文章右侧显示目录
		depth: 3, // 目录显示的最大标题层级，1 到 3
	},
	// 沿用旧站的图标，路径相对 /public 目录
	favicon: [
		{ src: "/assets/img/favicons/favicon.svg", sizes: "any" },
		{ src: "/assets/img/favicons/favicon-96x96.png", sizes: "96x96" },
		{ src: "/assets/img/favicons/favicon-32x32.png", sizes: "32x32" },
		{ src: "/assets/img/favicons/favicon-16x16.png", sizes: "16x16" },
		{
			src: "/assets/img/favicons/apple-touch-icon.png",
			rel: "apple-touch-icon",
			sizes: "180x180",
		},
	],
};

export const navBarConfig: NavBarConfig = {
	links: [
		LinkPreset.Home,
		LinkPreset.Archive,
		{ name: "随记", url: "/notes/" },
		{
			// 数据由 GitHub Actions 每天从 Bangumi 同步，见 scripts/fetch-bangumi.mjs
			name: "追番",
			url: "/bangumi/",
		},
		{
			// 列表、封面和歌词由 GitHub Actions 每天同步，见 scripts/fetch-music.mjs
			name: "歌单",
			url: "/music/",
		},
		{
			// 内容在 src/content/plans/，一期一个文件
			name: "最近计划",
			url: "/plans/",
		},
		{
			name: "GitHub",
			url: "https://github.com/acid-solution", // 站内链接不要带 base 路径，会自动补上
			external: true, // 显示外链图标，并在新标签页打开
		},
	],
};

export const profileConfig: ProfileConfig = {
	avatar: "assets/images/acid.jpg", // 相对 /src 目录；以 '/' 开头时相对 /public 目录
	name: "acid",
	bio: "记录生活，记录思考", // 侧栏个人卡片里名字下面那句。给搜索引擎看的站点描述是上面那个 description
	links: [
		{
			name: "GitHub",
			icon: "fa6-brands:github", // 图标代码见 https://icones.js.org/
			url: "https://github.com/acid-solution",
		},
		{
			name: "Email",
			icon: "fa6-regular:envelope",
			url: "mailto:acidsolution233@gmail.com",
		},
	],
};

export const licenseConfig: LicenseConfig = {
	// 旧站的文章页不显示许可协议，这里保持一致
	enable: false,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

export const commentConfig: CommentConfig = {
	enable: true,
	// 与旧站 _config.yml 里的 giscus 配置完全相同，参数说明见 https://giscus.app/zh-CN
	repo: "acid-solution/acid-solution.github.io",
	repoId: "R_kgDORpX_Ow",
	category: "Announcements",
	categoryId: "DIC_kwDORpX_O84C7Vn0",
	// 旧评论是按页面标题关联的，页面标题必须保持“文章标题 | 酸溶液”的格式，否则旧评论不会被带过来
	mapping: "title",
	reactionsEnabled: true,
	lang: "zh-CN",
};

export const expressiveCodeConfig: ExpressiveCodeConfig = {
	// 注意：部分样式（如背景色）在 astro.config.mjs 里被覆盖了
	// 请选择一个深色主题，这个博客主题目前只支持深色代码块背景
	theme: "github-dark",
};
