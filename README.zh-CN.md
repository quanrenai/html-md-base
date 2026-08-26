# HTML-MD-Base

[English](./README.md) | **[简体中文](./README.zh-CN.md)**

团队内部静态资源托管与分享工具。拖入 HTML 项目文件夹 / Markdown / 文本文件，即刻生成唯一访问地址 `https://<域名>/s/<short_id>`，团队成员通过 CAS 统一身份认证后在线访问；支持公开链接分享给外部用户。

## 功能特性

- **拖拽上传**：支持多文件、整个文件夹（保留目录结构），自动识别入口文件（index.html → 根目录 html → index/README.md）
- **唯一访问地址**：`https://<域名>/s/<short_id>`，一键复制、批量复制
- **目录管理**：自建多级目录组织项目，面包屑导航，上传时指定目标目录
- **Markdown 渲染**：`.md` 文件自动渲染为带样式的网页（服务端 marked 渲染 + 消毒，禁用脚本执行），支持 Mermaid 流程图
- **三级可见性**：`private` 仅自己 / `team` 团队登录可见 / `public` 公开免登录（可分享给客户）
- **有效期**：永久 / 1 / 7 / 30 / 90 天，过期自动下线并清理
- **安全审查**：8 条静态规则引擎（拦截钓鱼表单、Cookie 窃取、隐藏 iframe、挖矿脚本等）+ 可选 LLM 语义审查；预览页 CSP 安全头；Markdown 页完全禁用脚本
- **版本覆盖**：对已有项目重新上传自动生成新版本，历史版本可查
- **搜索与标签**：按名称搜索、标签筛选
- **访问统计**：访问次数、今日访问、最近访问记录
- **中英双语界面**：开箱即用（见[多语言](#多语言-i18n)）

## 技术栈

| 层 | 选型 |
|----|------|
| 后端 | Node.js 20 + Express 4 |
| 数据库 | MySQL 8.0（mysql2 原生 SQL） |
| 文件存储 | 本地磁盘 `./storage/`（按 short_id 分目录） |
| 认证 | CAS 3.0（统一身份认证）/ dev 本地账户 |
| 前端 | 原生 HTML/CSS/JS，无构建步骤 |
| Markdown | marked（服务端渲染） |

## 目录结构

```
html-md-base/
├── server/
│   ├── index.js              # 入口：Express + session + 过期清理定时器
│   ├── config.js             # .env 配置（含文件类型白名单）
│   ├── i18n.js               # 服务端中英文案词典
│   ├── db.js                 # MySQL 连接池
│   ├── routes/
│   │   ├── auth.js           # CAS 登录/回调/登出 + dev 登录页
│   │   ├── projects.js       # 项目 CRUD / 版本 / 标签 / 可见性 / 有效期
│   │   ├── dirs.js           # 目录 CRUD / 面包屑路径
│   │   └── serve.js          # /s/:shortId 页面与静态资源访问
│   ├── middleware/           # authGuard / multer 上传 / 安全头
│   ├── services/             # cas / project / dir / storage / review / llm / access / expiration
│   └── utils/                # shortId / mime / 文件名修复 / 入口识别 / markdown 渲染 / 目录索引
├── public/                   # 前端（index.html + css + js，含 js/i18n.js）
├── sql/
│   ├── schema.sql            # 完整初始化脚本（幂等，可重复执行）
│   ├── migrate_directories.sql
│   └── migrate_public_visibility.sql   # 旧版本升级用
├── storage/                  # 上传文件存储（gitignore，需可写）
├── .env.example
└── package.json
```

## 快速开始（本地开发）

```bash
# 1. 安装依赖
npm install

# 2. 初始化数据库（创建库表 + 种子配置）
mysql -u root -p < sql/schema.sql

# 3. 准备环境变量
cp .env.example .env

# 4. 启动（dev 模式：本地 admin 账户登录，无需 CAS）
npm run dev
```

打开 `http://localhost:3000`，使用 `.env` 中的 `DEV_ADMIN_USER` / `DEV_ADMIN_PASS`（默认 `admin` / `admin123`）登录。

## 配置说明

### .env（进程级配置）

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 监听端口 | 3000 |
| `SERVICE_URL` | 服务对外地址（用于拼接分享链接） | http://localhost:3000 |
| `AUTH_MODE` | `cas` 走统一身份认证；`dev` 用本地管理员账户 | dev |
| `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` | dev 模式账户 | admin / admin123 |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASS` / `DB_NAME` | MySQL 连接 | localhost:3306/html_base |
| `SESSION_SECRET` | session 签名密钥，**生产必改** | - |
| `STORAGE_DIR` | 上传文件存储目录 | ./storage |
| `REVIEW_MODE` | `strict` 同步审查 / `standard` 异步审查 / `relaxed` 仅基础校验 | standard |

### sys_configs 表（业务配置，改库即生效，无需重启）

| 键 | 说明 |
|----|------|
| `cas_server_url_prefix` | CAS 服务地址前缀 |
| `cas_login_url` | CAS 登录页 |
| `cas_validate_path` | Ticket 验证路径（`/serviceValidate`） |
| `cas_callback_url` | 完整回调地址，**必须与 CAS 平台登记的 Service URL 完全一致** |
| `server_name` | 服务域名 |
| `frontend_origin` | 前端域名 |
| `llm_api_url` / `llm_api_key` / `llm_model` | LLM 审查配置，`llm_api_url` 为空则跳过 LLM 审查 |

## 多语言（i18n）

界面、服务端渲染页面（登录页、Markdown 渲染页、目录索引页）以及 API 错误消息均支持**简体中文**和**英文**。

- 语言协商链：URL `?lang=` > cookie `lang` > 浏览器 `Accept-Language` > 兜底 `zh`
- 主界面右上角 `中` / `EN` 按钮切换语言；分享页点击页面上的 `中文 · English` 链接切换；选择保存在 `lang` cookie 中
- 词典位于 `server/i18n.js`（服务端）与 `public/js/i18n.js`（前端）。新增语言只需在两个文件中各加一份词典，并扩展 `SUPPORTED` 列表

## 发布测试/生产环境

### 1. 切换 CAS 认证

```bash
# .env
AUTH_MODE=cas
SERVICE_URL=https://你的域名
SESSION_SECRET=<随机长字符串>
```

### 2. 更新数据库中的 CAS 配置

```sql
USE html_base;
UPDATE sys_configs SET config_value = 'https://你的域名/auth/callback' WHERE config_key = 'cas_callback_url';
UPDATE sys_configs SET config_value = '你的域名'                        WHERE config_key = 'server_name';
UPDATE sys_configs SET config_value = 'https://你的域名'                WHERE config_key = 'frontend_origin';
```

在 CAS 管理平台登记应用回调地址，须与 `cas_callback_url` **字符串完全一致**。

### 3. PM2 守护进程

```bash
npm install -g pm2
pm2 start server/index.js --name html-md-base
pm2 save
```

### 4. Nginx 反向代理

```nginx
server {
    listen 80;
    server_name 你的域名;
    # 如有证书，建议 443 + 强制跳转

    client_max_body_size 220m;   # 单项目上限 200MB + 余量

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

> 反向代理头必须正确传递：CAS 回调与访问日志 IP 依赖 `X-Forwarded-*`。

### 5. 备份建议

```bash
# 每日备份数据库 + 上传文件
mysqldump -u root -p html_base > backup_$(date +%F).sql
tar czf storage_$(date +%F).tar.gz storage/
```

## API 概览

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/auth/login` | 跳转登录（CAS 或 dev 登录页） |
| GET | `/auth/callback` | CAS 回调验证 ticket |
| GET | `/auth/me` | 当前用户信息 |
| POST | `/api/projects` | 上传创建项目（multipart: files, name?, expiresIn?, visibility?, dirId?） |
| GET | `/api/projects?dirId=` | 当前目录项目列表 |
| GET | `/api/projects/search?q=&tag=` | 全局搜索 |
| POST | `/api/projects/:id/upload` | 覆盖上传（版本 +1） |
| PUT | `/api/projects/:id/tags` | 设置标签 |
| PUT | `/api/projects/:id/visibility` | 修改可见性 |
| PUT | `/api/projects/:id/expires` | 修改有效期 |
| DELETE | `/api/projects` / `/api/projects/:id` | 批量/单个删除 |
| GET/POST/DELETE | `/api/dirs` | 目录列表/创建/递归删除 |
| GET | `/api/dirs/path?id=` | 面包屑路径 |
| GET | `/s/:shortId` | 访问页面（HTML 直出 / MD 渲染 / 目录索引） |
| GET | `/s/:shortId/*` | 关联静态资源 |

## 安全说明

- **文件类型白名单**：仅接受网页/文本类（html、css、js、md、txt、json、svg 等）及配套图片、字体；pdf、Office、压缩包、音视频、可执行文件一律拒绝
- **规则审查**：禁止扩展名、外部脚本引用、eval/Function、Cookie 外发、钓鱼表单、隐藏 iframe、键盘记录、挖矿特征
- **运行时**：预览页 CSP 限制资源来源；Markdown 渲染页 `default-src 'none'` 完全禁用脚本；路径穿越防护
- **访问控制**：`team`/`private` 需 CAS 登录态；`public` 链接任何人可访问——对外分享前请确认内容审查已通过

## 常见问题

| 问题 | 处理 |
|------|------|
| CAS 回调报 ticket 验证失败 | 核对 `cas_callback_url` 与 CAS 平台登记地址是否逐字符一致 |
| 反代后回调地址变成内网 IP | 检查 Nginx 是否传递 `X-Forwarded-Proto` / `X-Forwarded-Host` |
| 上传中文文件名乱码 | 已在服务端修复（latin1→utf8 还原），无需处理 |
| 旧版本数据库升级 | 按需执行 `sql/migrate_public_visibility.sql`、`sql/migrate_directories.sql` |
| 彻底重置数据库 | `DROP DATABASE html_base;` 后重新执行 `sql/schema.sql` |

## 许可证

[MIT](./LICENSE) © 2026 quanrenai.Soy
