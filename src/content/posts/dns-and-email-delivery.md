---
title: "从域名解析到邮件代发：一封验证码是怎么送达的？"
published: 2026-12-31
description: "结合 DNS 管理面板和 Resend 邮件代发的实际配置，理解 DNS、反向代理、SPF、DKIM 与 DMARC。"
tags: [DNS, 邮件, 后端, 网络]
category: 技术与学习
draft: false
---

搭建一个带有注册功能的网站，经常会遇到两类配置：一是购买域名后，在 DNS 管理面板中填写 A、CNAME 等记录，让别人能够通过域名访问网站；二是接入 Resend 之类的邮件服务，让后端能够给用户发送验证码。

为什么发送邮件也需要配置 DNS？为什么一个网站的发件人可以是自己的域名，但邮件实际上由第三方服务器发出？这些看起来不同的操作，其实可以通过同一条链路理解。

本文结合实际配置结构来说明。为避免公开账户及服务器信息，图中的域名统一替换为 `example.com`，IP 使用专门用于文档示例的地址，密钥省略。配置图是根据实际记录脱敏重绘的示意图，不代表可以直接复制使用。

## 大纲

1. 域名是什么？为什么需要 DNS？
2. DNS 如何找到真正的服务器？
3. A、CNAME、MX、TXT 等记录分别有什么用？
4. 网站为什么可以共用同一台服务器？
5. 邮件代发平台如何替自己的程序发送邮件？
6. SPF、DKIM、DMARC 如何证明发件人的身份？
7. 结合 Resend，串起来看完整流程。

## 一、域名是什么？

网络上的设备通过 IP 地址进行通信，但我们显然不希望每次访问网站都记住一串数字。因此我们给网络服务起一个更容易记忆的名字，例如 `example.com`，这就是域名。

购买域名并不等于购买服务器。域名是你可以管理的互联网名字，服务器才是实际运行程序、存储数据的计算机。两者之间需要一个系统来建立对应关系，这就是 DNS（Domain Name System，域名系统）。

例如，一个博客的地址是 `blog.example.com`，服务器的 IP 是 `203.0.113.10`。在 DNS 中添加相应的 A 记录后，浏览器就有办法查询到这个 IP。

## 二、DNS 如何找到真正的服务器？

假设浏览器要访问 `jobpilot.example.com`。如果本机和递归解析器都没有有效缓存，解析器需要按照 DNS 的层级寻找答案。

![DNS 分层查询流程：递归解析器向根、顶级域和权威 DNS 查询](/assets/dns-mail/dns-query.svg)

整个过程可以理解为不断询问下一站：

1. 操作系统或浏览器向递归 DNS 解析器提出查询。
2. 递归解析器询问根域名服务器：谁负责管理 `.com`？
3. 接着询问 `.com` 的顶级域名服务器：谁负责管理 `example.com`？
4. 最后向 `example.com` 的权威 DNS 服务器查询 `jobpilot` 的 A 记录，得到 IP 地址。
5. 递归解析器把最终答案返回，浏览器才可以连接网站。

根服务器不需要记住全球所有域名对应的 IP，只需要知道下一层在哪里。这种分层和委托的设计，使得每个人都可以分别管理自己的域名，而不用维护一个存放全世界网站地址的中央数据库。

### 为什么域名解析有时没有立即生效？

DNS 会缓存查询结果。下面这张根据实际配置脱敏重绘的管理面板中，每条记录都设置了 TTL（Time To Live）为 10 分钟。

![实际配置结构：两个 A 记录、邮件 CNAME、DKIM 公钥与 DMARC TXT 记录](/assets/dns-mail/dns-panel.svg)

TTL 规定了这条 DNS 记录的缓存有效时间。假如今天把网站的 IP 从 A 服务器改成 B 服务器，而某个递归解析器刚刚缓存了旧地址，它通常要等现有缓存到期才会重新查询。因此，不同用户可能在短时间内访问到不同的服务器。

这也解释了为什么有时在 DNS 后台修改完记录，自己的电脑仍然访问旧地址。并不是所有 DNS 服务器都同时主动接收一次更新，而是查询方逐渐更新自己的缓存。

## 三、常见的 DNS 记录

DNS 不仅能回答一个域名对应哪个 IP，还可以告诉其他系统应该向谁投递邮件、去哪里查询服务，以及一个域名公布了哪些认证信息。

| 类型 | 通俗理解 | 用途 | 实际例子 |
| --- | --- | --- | --- |
| A | 名字 → IPv4 地址 | 网站指向服务器 | `blog.example.com → 203.0.113.10`，访问博客时找到 IPv4 地址。 |
| AAAA | 名字 → IPv6 地址 | IPv6 网络访问 | `blog.example.com → 2001:db8::10`，让支持 IPv6 的设备访问博客。 |
| CNAME | 名字 → 另一个名字 | 接入第三方网站、CDN、邮件服务 | `blog.example.com → username.github.io`，用自己的域名接入 GitHub Pages。 |
| ALIAS | DNS 服务商查询另一个域名并返回地址 | 根域名接入第三方服务 | `example.com → hosting.example.net`，托管方调整 IP 时不必手动逐次修改。 |
| NS | 这个域名由谁负责解析 | 指定权威 DNS 服务器、子域名委托 | 将域名的 NS 设置为 Cloudflare 分配的服务器，由它负责域名解析。 |
| MX | 这个域名的邮件应投递给谁 | 接收邮件 | `example.com → mx.example.net`，给 `admin@example.com` 发信时找到收件邮件服务器。 |
| TXT | 在 DNS 中公布一段文字 | 验证域名所有权、邮件认证 | `v=spf1 include:_spf.google.com ~all`，声明允许 Google 指定的服务器代表该域名发信。 |
| SRV | 某类服务在哪台服务器的哪个端口 | 特定协议的服务发现 | `_sip._tcp.example.com → sip.example.com:5060`，让网络电话客户端找到 SIP 服务。 |

ALIAS 并不是标准 DNS 记录类型，而是部分 DNS 服务商提供的功能，具体名称和行为因服务商而异。普通 CNAME 返回另一个域名，ALIAS 或类似的扁平化功能则由服务商解析目标并返回相应地址，因此可以用在根域名上。

### 管理面板中的各个字段是什么意思？

结合上面的配置图，以第一条 A 记录为例：

| 字段 | 配置值 | 含义 |
| --- | --- | --- |
| 记录类型 | A | 返回 IPv4 地址。 |
| 主机记录 | studyflow | 在当前域名下添加子域名。完整名称是 `studyflow.example.com`。 |
| 记录值 | 203.0.113.10 | 访问时应找到的服务器 IP。 |
| TTL | 10 分钟 | DNS 查询结果的缓存有效期。 |

主机记录中填写 `@`，通常表示域名本身 `example.com`。填写 `send.mail`，则表示 `send.mail.example.com`。

另外，CNAME 不是网页跳转。即便 `blog.example.com` 通过 CNAME 找到 GitHub Pages 的地址，浏览器地址栏仍然可以保留自己的博客域名；当然，托管端也必须配置这个自定义域名及相应的 HTTPS 证书。

## 四、多个域名为什么能指向同一个 IP？

配置图中的 StudyFlow 和 JobPilot 都通过 A 记录指向了同一个服务器 IP。这不是配置错误。一台服务器可以运行多个网站，DNS 只需要帮助客户端找到这台机器。

![两个域名指向同一 IP，Nginx 根据访问域名将请求交给不同应用](/assets/dns-mail/virtual-host.svg)

例如，服务器上有两个应用，一个监听内部端口 3000，另一个监听 8080。对外由 Nginx 统一提供 HTTPS 服务。当 Nginx 收到请求后，可以根据访问域名选择服务。

如果使用 Nginx，配置思路可以简化成下面这样（省略 HTTPS 证书配置，端口仅为举例）：

```nginx
server {
    server_name studyflow.example.com;
    location / {
        proxy_pass http://127.0.0.1:3000;
    }
}
server {
    server_name jobpilot.example.com;
    location / {
        proxy_pass http://127.0.0.1:8080;
    }
}
```

TLS 握手中的 SNI 可以帮助服务器选择对应站点的证书，HTTP 请求中的 Host（HTTP/2、HTTP/3 使用相应的 :authority 信息）则让服务器知道请求针对哪个网站。

所以，DNS 负责**找到服务器**，反向代理负责**在服务器内部找到正确的应用**。

## 五、Resend 为什么可以代发邮件？

假设一个网站注册时需要给用户发送验证码。我们当然可以自行搭建邮件服务器，但除了真正把邮件发出去，还要处理邮件排队、重试、退信、发送频率、IP 信誉以及反垃圾邮件等问题。

因此，很多后端项目选择专业的邮件服务，而不是自行建设整套邮件系统。Resend 就是这样的平台。

程序只需要调用 Resend API，告诉它邮件的收件人、发件人、标题和正文。Resend 接收到请求后，再通过自己的邮件系统和 SMTP（Simple Mail Transfer Protocol，简单邮件传输协议）联系收件方的邮件服务器。

下面是一段简化的 JavaScript 后端调用示例：

```javascript
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

await resend.emails.send({
    from: "JobPilot <noreply@mail.example.com>",
    to: "user@example.net",
    subject: "注册验证码",
    text: "您的验证码是 123456"
});
```

真实系统应随机生成验证码、设置有效期，并在后端校验和限制发送频率。这里的固定验证码只是展示接口参数的含义。

### API Key 与域名验证有什么区别？

| 授权 | 谁来检查 | 证明什么 |
| --- | --- | --- |
| API Key | Resend | 这个程序有权使用账户的邮件发送接口。 |
| 域名验证 | Resend 及相关 DNS 配置 | 账户有权使用指定域名发信。 |
| 邮件认证 | 收件邮件服务器 | 邮件的发送服务器或签名获得了认证，并与显示发件人符合对齐规则。 |

API Key 是调用服务的凭证，相当于接口密码。实际使用时，应保存到后端环境变量或密钥管理服务中，不能放在浏览器前端、博客和公开 GitHub 仓库里。

例如，Resend 的密钥权限可以分为 Full access 和 Sending access。网站只是调用接口发送验证码时，通常使用限定发信域名的 Sending access 即可，无需授予管理整个账户的权限。

然而，即使 Resend 允许你调用 API，收件方仍然需要判断一件事情：这封邮件是真的来自你的域名，还是有人冒充了你的域名？

## 六、收件人为什么相信这封邮件真的是你发的？

单纯显示 `noreply@mail.example.com` 并不能证明邮件确实来自该域名。邮件传输系统中的发件地址是可以填写的，如果没有额外的认证机制，攻击者也能填写别人的发件人地址。

先来看一封邮件中与认证有关的三个字段（以下地址和签名是示例，而非真实邮件原文）。

![一封邮件上的三种身份与 SPF、DKIM、DMARC 的验证对象](/assets/dns-mail/mail-auth.svg)

SPF、DKIM 和 DMARC 分别解决不同层面的问题。

### SPF：谁有资格代我发信？

域名持有者通过 DNS 公布允许发送邮件的服务器范围。收件方拿到邮件后，会检查实际发送服务器的 IP 是否获得了信封发件地址域名的授权。

这里的**信封发件人**与用户肉眼看到的 From 地址不是同一个概念。信封发件人是 SMTP 传输时通过 MAIL FROM 指定的地址，正常投递后通常会反映在 Return-Path 头部中，还承担退信处理等作用。

回到第二节的 DNS 配置图，其中有这样一条 CNAME 记录：

| 类型 | 主机记录 | 记录值 |
| --- | --- | --- |
| CNAME | `send.mail` | `send.forge.rmta.net` |

这条记录把 `send.mail.example.com` 指向 Resend 管理的域名。Resend Forge 的[官方配置文档](https://resend.com/changelog/activate-forge-api)将这类 CNAME 用于 SPF 和发信基础设施的 Return-Path 配置。因此，相关 SPF 规则可以由 Resend 维护，而不必由网站开发者逐个填写邮件服务器的 IP 地址。

假设邮件包含以下信息：

- 显示的发件人：`noreply@mail.example.com`。
- 信封发件人：`bounce@send.mail.example.com`。
- 实际发送服务器：Resend 的邮件服务器。

收件方首先获取实际发送邮件的服务器 IP，然后查询 `send.mail.example.com` 的 SPF 规则。DNS 可以沿着 CNAME 找到服务商维护的记录，从而判断这个 IP 是否允许发信。

如果 Resend 更换邮件服务器，只需更新自己维护的相应配置，域名持有者不必每次都修改自己的 DNS。

配置面板中还有一条 `rsend.mail` 指向区域邮件基础设施的 CNAME，具体使用目的和记录值应以 Resend 给该域名实际生成的配置为准，不需要根据名字猜测。

SPF 解决的是**谁有权从信封发件域名发信**，并没有直接认证用户看到的 From 域名。

### DKIM：如何证明邮件确实经过授权方签名？

仅仅知道发信服务器 IP 是否经过授权还不够。我们还希望验证邮件确实由持有指定签名密钥的一方签过名，并且被签名的内容在传输过程中没有被篡改。

DKIM 使用非对称密码学。Resend 持有签名私钥，生成与邮件内容对应的数字签名。域名持有者则将用于验签的公钥公布在 DNS 中。

具体来说，假设邮件包含这样的 DKIM 签名头部：

```text
DKIM-Signature: v=1; d=mail.example.com; s=resend; ...
```

其中 `d` 是签名域名，`s` 是用于选择密钥的标识（selector）。于是收件方知道应该查询：

```text
resend._domainkey.mail.example.com
```

配置图中的 `resend._domainkey.mail` 正是这种 TXT 记录，记录值中包含公钥（图中省略）。收件方查询公钥并验证邮件签名。只有公钥不能生成有效签名，因此公开公钥不会使别人获得签名能力。

这就相当于 Resend 在邮件上加盖一个可以被收件方独立验证的电子印章。与传统印章不同，邮件中被签名的正文和头部内容如果发生不兼容的修改，也可能导致验签失败。

### DMARC：认证的域名与显示的发件人是否一致？

SPF 或 DKIM 认证成功，并不意味着显示的发件人一定是真实的。例如，攻击者完全可以使用自己的域名通过 SPF 和 DKIM，却在 From 中填写别人的域名。

DMARC 要解决的就是这个问题：至少有一项 SPF 或 DKIM 认证成功，并且其认证域名要与 From 域名符合对齐规则。

以下以默认的宽松对齐方式为例：

| 场景 | From 域名 | 通过认证的域名 | DMARC |
| --- | --- | --- | --- |
| 正常代发（SPF） | `mail.example.com` | `send.mail.example.com` | 通过，属于同一组织域名。 |
| 正常签名（DKIM） | `mail.example.com` | `mail.example.com` | 通过，完全一致。 |
| 冒充发件人 | `mail.example.com` | `attacker.example.net` | 如果没有另一项通过且对齐的认证，则失败。 |

严格对齐要求完全一致，宽松对齐通常允许同一组织域名下的子域名进行对齐。

域名所有者还可以使用 DMARC 记录公布对验证失败邮件的处理策略。第二节的配置图中有这样一条 TXT 记录：

```text
主机记录：_dmarc
记录值：v=DMARC1; p=none
```

这里的 `p` 表示域名所有者公布的策略：

- `p=none`：不要求因 DMARC 失败额外拦截，适合观察阶段。
- `p=quarantine`：建议将失败的邮件视为可疑邮件，例如放到垃圾邮件文件夹。
- `p=reject`：建议拒收失败的邮件。

在没有更具体的适用策略时，上述域名的配置是观察模式。收件方仍然可以根据自身的反垃圾邮件系统拒收或隔离邮件；即使通过 DMARC，也不意味着邮件必定进入收件箱。

## 七、将这些机制串起来

现在我们可以回到最开始的问题：一封网站注册验证码是怎么送达的？

首先是配置阶段。域名持有者在 Resend 添加发信域名，按照平台提供的要求，在 DNS 中配置相应的认证和邮件基础设施记录。待 Resend 验证通过后，后台程序便可以使用具备发信权限的 API Key 调用服务。

接下来是发信阶段。

![验证码从用户注册、后端调用 Resend、SMTP 转发到收件方验证的完整流程](/assets/dns-mail/mail-flow.svg)

1. 用户在网站填写邮箱，提交注册请求。
2. 网站后端生成验证码，并调用 Resend 的发送接口。
3. Resend 检查 API Key 与发信域名权限，生成邮件和 DKIM 签名。
4. Resend 根据收件地址的域名查询 MX 记录，通过 SMTP 联系收件方邮件服务器。
5. 收件服务器根据发件域名的 DNS 记录进行 SPF、DKIM、DMARC 检查，结合自身过滤策略决定如何处理邮件。
6. 如果成功投递，用户就能在邮箱中看到验证码，并返回网站完成验证。

需要注意的是，能够以某个域名发送邮件，并不意味着该发件地址已经拥有用于接收邮件的收件箱。如果希望接收用户的回复，还需要配置相应的邮件接收服务（通常涉及 MX），或者在邮件中指定能够接收邮件的 Reply-To 地址。

另外，Resend API 返回了邮件 ID，通常意味着平台已接受发送请求，不代表邮件已经进入收件箱。后端可以通过投递、退信等事件了解后续状态。

整个过程的关键在于：**DNS 不负责运行网站，也不负责实际传输邮件。它负责向互联网发布地址、服务和授权信息；网站服务器负责业务逻辑；邮件代发平台承担实际发送工作；收件方则独立进行认证和投递判断。**

### 参考资料

- [ICANN：Resolver](https://www.icann.org/en/icann-acronyms-and-terms/resolver-en)
- [Cloudflare：DNS 记录类型](https://developers.cloudflare.com/dns/manage-dns-records/reference/dns-record-types/)
- [Resend：Verified Domains](https://resend.com/docs/dashboard/domains/introduction)
- [Resend：API Key 权限](https://resend.com/docs/dashboard/api-keys/permissions)
- [Resend：Forge 配置与 CNAME](https://resend.com/changelog/activate-forge-api)
- [RFC 7208：SPF](https://www.rfc-editor.org/rfc/rfc7208)
- [RFC 6376：DKIM](https://www.rfc-editor.org/rfc/rfc6376)
- [RFC 9989：DMARC](https://www.rfc-editor.org/rfc/rfc9989.html)
