# 部署说明：GitHub Pages 已上线 🎉

## ✅ 当前线上地址

**https://sweetpig97.github.io/igan-health/**

仓库：https://github.com/sweetpig97/igan-health （public，Pages 从 main 分支根目录部署，已通过 16/16 自动化测试）

更新发布：改 `../igan-wechat/igan.html` → `./sync.sh` → `git add -A && git commit -m ... && git push`，等 1 分钟即生效。

---

## 方法一：gh CLI（推荐，2 条命令）

```bash
# 1) 登录（首次，浏览器授权一次）
gh auth login

# 2) 创建仓库并推送（名称可改）
cd igan-site
gh repo create igan-health --public --source=. --push

# 3) 启用 Pages（一条命令，等 1-2 分钟生效）
gh api repos/{你的GitHub用户名}/igan-health/pages \
  -f "source[branch]=main" -f "source[path]=/"
```

上线地址：`https://{你的GitHub用户名}.github.io/igan-health/`

---

## 方法二：纯 git（不用 gh）

```bash
cd igan-site
git remote add origin https://github.com/{你的GitHub用户名}/igan-health.git
git push -u origin main
```

然后浏览器打开 GitHub 仓库 → **Settings → Pages** → Source 选 `Deploy from a branch` → `main` / `/(root)` → Save。等 1-2 分钟即生效。

---

## 之后放入微信菜单

公众号后台 → 自定义菜单 → 菜单类型「跳转网页」：

| 菜单 | 链接 |
|---|---|
| 🍚 饮食记录 | `https://你的用户名.github.io/igan-health/` |
| 📈 指标趋势 | `https://你的用户名.github.io/igan-health/#trend` |
| 💡 转阴建议 | `https://你的用户名.github.io/igan-health/#advice` |

---

## 本地预览（随时可测）

```bash
cd igan-site && node server.js
# 打开 http://localhost:8080
# 手机测试：同一WiFi下访问 http://电脑局域网IP:8080
```
（`server.js` 即刚才启动的零依赖静态服务器）

---

## 更新发布

改了 `../igan-wechat/igan.html` 后：

```bash
./sync.sh        # 重新生成 index.html
git add -A && git commit -m "update" && git push
```

---

## 常见问题

- **推送 403**：未登录，先 `gh auth login` 或配置 SSH key
- **Pages 报 404**：等 2 分钟，或检查 Settings→Pages 分支/路径是否选对
- **微信内打不开**：确认 https 正常；微信内置浏览器对未备案大陆域名有拦截提示，腾讯云 COS 或备案域名体验最好（GitHub Pages 在国外，微信一般可访问但速度一般，可做国内镜像，见 `../igan-wechat-account/01-公众号接入指南.md`）
---

## 📌 2026-08 结论（手机实测）

- ✅ **正式入口：GitHub Pages**（手机微信/浏览器实测正常打开）
- ❌ **COS 默认域名弃用**：手机浏览器把 *.myqcloud.com 当"存储下载域名"，会下载 HTML 文件而非渲染（服务器本身验证无误，纯浏览器识别问题）
- 🆙 国内加速升级路径：**微信云开发静态托管（CloudBase）**（*.tcloudbaseapp.com，微信官方平台、无需备案）或 **备案域名 + CDN**（生产级）
