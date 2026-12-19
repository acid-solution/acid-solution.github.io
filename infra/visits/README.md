# 博客访问计数

GitHub Pages 仍然只托管静态页面。侧栏由博客自身的代码向 Cloudflare Worker 发出请求；Worker 只用 D1 累加一个整数，返回 JSON。浏览器不载入统计服务提供的脚本，也不发送具体文章地址、不带 Cookie。代码不保存访客标识或 IP；托管平台本身仍会处理网络请求。

## 启用顺序

1. 用站主自己的 Cloudflare 账户创建名为 acid-blog-visits 的 D1 数据库。将其 ID 填入本目录的 wrangler.toml，再对目标数据库执行 schema.sql。
2. 若要承接旧数字，上线前从旧页面记录当时的公开总数。在 Cloudflare 控制台把 site_visits 表 id=1 的 visits 一次性改为该整数；确认数据库和旧数值后再发布。不能确认就从零开始。应用公开接口不允许设置总数。
3. 部署 Worker。在 GitHub 仓库的 Actions **Variables** 设置 PUBLIC_VISITS_ENDPOINT，值为 Worker 的 HTTPS 地址加 /visits。然后才合入网站改动。没有设置时该行默认不显示。
4. 用生产博客打开首页并站内跳转一次，检查访问数各加一。检查没有不蒜子的脚本请求。确认找不到计数服务时正文和播放器照常可用。

这是页面访问量，不是独立访客数。刷新也是一次访问。Origin 限制能防止其他站点的浏览器直接调用，但不是反刷保证；若计数被灌水，可加平台限流，不能把这个数字当作审计数据。
