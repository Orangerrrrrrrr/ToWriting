# 安全策略（Security Policy）

## 安全边界说明

ToWriting 是**本地优先（Local-First）**桌面/浏览器工作台：

- 后端默认且仅监听 `127.0.0.1` 回环地址，不面向公网部署；
- CORS 仅放行本机同源及 Vite 本地开发端口；
- `POST /api/config/test` 仅在目标 `baseUrl` 与已存渠道同源时复用已保存的 API Key；
- 外部未清洗 HTML 预览运行在 `<iframe sandbox="">` 隔离沙箱内；
- 上传文件限制图片后缀白名单，静态 SVG 返回 `Content-Security-Policy: sandbox`。

请勿直接将 ToWriting 服务端暴露到公网或未受信任的局域网环境。

## 漏洞报告

如果你发现安全隐患（如 XSS、路径穿越、密钥泄漏、SSRF 等），**请勿在公开 Issue 中直接贴出可利用细节**。你可以：

1. 在仓库页面使用 **Security → Report a vulnerability**（如已开启 Private Vulnerability Reporting）；
2. 或先提交一个不含敏感利用细节的 [Issue](https://github.com/Orangerrrrrrrr/ToWriting/issues) 标题请求私下联系。

我们会尽快核查并修复。
