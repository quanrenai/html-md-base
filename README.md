# HTML-MD-Base

**[English](./README.md)** | [简体中文](./README.zh-CN.md)

A self-hosted static content hosting and sharing tool for teams. Drop in an HTML project folder, a Markdown file, or plain text — HTML-MD-Base instantly serves it at a unique URL like `https://<your-domain>/s/<short_id>`. Team members access it through CAS single sign-on; individual items can also be marked public and shared with outside users.

## Features

- **Drag & drop upload** — multiple files or whole folders (structure preserved), with automatic entry-file detection (`index.html` → root-level HTML → `index`/`README.md`)
- **Unique share URL** — `https://<your-domain>/s/<short_id>`, one-click copy or batch copy
- **Folder management** — organize projects in nested folders with breadcrumb navigation; pick a destination folder at upload time
- **Markdown rendering** — `.md` files are rendered as styled pages on the server (marked + sanitize-html, scripts disabled); Mermaid diagrams supported
- **Three visibility levels** — `private` (owner only) / `team` (login required) / `public` (no login, shareable with clients)
- **Expiry** — never / 1 / 7 / 30 / 90 days; expired items are taken offline and cleaned up automatically
- **Security review** — an 8-rule static engine (blocks phishing forms, cookie exfiltration, hidden iframes, crypto-mining scripts, …) plus an optional LLM-based semantic review; CSP headers on preview pages; scripts fully disabled on Markdown pages
- **Versioning** — re-uploading to an existing project creates a new version; history is kept
- **Search & tags** — search by name, filter by tag
- **Access stats** — view counts, daily views, recent access log
- **Bilingual UI** — Simplified Chinese and English out of the box (see [i18n](#internationalization-i18n))

## Tech Stack

| Layer | Choice |
|----|------|
| Backend | Node.js 20 + Express 4 |
| Database | MySQL 8.0 (mysql2, raw SQL) |
| File storage | Local disk `./storage/` (one directory per short_id) |
| Auth | CAS 3.0 SSO / local dev account |
| Frontend | Vanilla HTML/CSS/JS, no build step |
| Markdown | marked (server-side rendering) |

## Project Structure

```
html-md-base/
├── server/
│   ├── index.js              # Entry: Express + session + expiry timer
│   ├── config.js             # .env config (incl. file-type whitelist)
│   ├── i18n.js               # Server-side zh/en message catalogs
│   ├── db.js                 # MySQL connection pool
│   ├── routes/
│   │   ├── auth.js           # CAS login/callback/logout + dev login page
│   │   ├── projects.js       # Project CRUD / versions / tags / visibility / expiry
│   │   ├── dirs.js           # Folder CRUD / breadcrumb path
│   │   └── serve.js          # /s/:shortId pages and static asset serving
│   ├── middleware/           # authGuard / multer upload / security headers
│   ├── services/             # cas / project / dir / storage / review / llm / access / expiration
│   └── utils/                # shortId / mime / filename fix / entry detection / markdown / directory index
├── public/                   # Frontend (index.html + css + js, incl. js/i18n.js)
├── sql/
│   ├── schema.sql            # Full idempotent initialization script
│   ├── migrate_directories.sql
│   └── migrate_public_visibility.sql   # For upgrading older databases
├── storage/                  # Uploaded files (gitignored, must be writable)
├── .env.example
└── package.json
```

## Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Initialize the database (creates tables + seed config)
mysql -u root -p < sql/schema.sql

# 3. Prepare environment variables
cp .env.example .env

# 4. Start (dev mode: local admin account, no CAS needed)
npm run dev
```

Open `http://localhost:3000` and sign in with `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` from `.env` (default `admin` / `admin123`).

## Configuration

### `.env` (process-level)

| Variable | Description | Default |
|------|------|--------|
| `PORT` | Listen port | 3000 |
| `SERVICE_URL` | Public-facing URL (used to build share links) | http://localhost:3000 |
| `AUTH_MODE` | `cas` for SSO; `dev` for the local admin account | dev |
| `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` | dev-mode credentials | admin / admin123 |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASS` / `DB_NAME` | MySQL connection | localhost:3306/html_base |
| `SESSION_SECRET` | Session signing secret — **must change in production** | - |
| `STORAGE_DIR` | Upload storage directory | ./storage |
| `REVIEW_MODE` | `strict` synchronous / `standard` asynchronous / `relaxed` basic validation only | standard |

### `sys_configs` table (business config — edit the DB, takes effect without restart)

| Key | Description |
|----|------|
| `cas_server_url_prefix` | CAS server URL prefix |
| `cas_login_url` | CAS login page |
| `cas_validate_path` | Ticket validation path (`/serviceValidate`) |
| `cas_callback_url` | Full callback URL — **must match the Service URL registered on the CAS platform exactly** |
| `server_name` | Service domain |
| `frontend_origin` | Frontend origin |
| `llm_api_url` / `llm_api_key` / `llm_model` | LLM review config; empty `llm_api_url` skips LLM review |

## Internationalization (i18n)

The UI, the server-rendered pages (login page, Markdown viewer, directory index) and API error messages are available in **Simplified Chinese** and **English**.

- Language is resolved as: URL `?lang=` → cookie `lang` → browser `Accept-Language` → fallback `zh`
- Switch language from the header toggle (`中` / `EN`) on the main page, or via the `中文 · English` link on share pages; the choice is remembered in the `lang` cookie
- Message catalogs live in `server/i18n.js` (server) and `public/js/i18n.js` (frontend). To add a language, add a new catalog in both files and extend the `SUPPORTED` list

## Deploying to Staging / Production

### 1. Switch to CAS authentication

```bash
# .env
AUTH_MODE=cas
SERVICE_URL=https://your-domain
SESSION_SECRET=<long random string>
```

### 2. Update CAS settings in the database

```sql
USE html_base;
UPDATE sys_configs SET config_value = 'https://your-domain/auth/callback' WHERE config_key = 'cas_callback_url';
UPDATE sys_configs SET config_value = 'your-domain'                     WHERE config_key = 'server_name';
UPDATE sys_configs SET config_value = 'https://your-domain'             WHERE config_key = 'frontend_origin';
```

Register the callback URL on your CAS admin platform — it must match `cas_callback_url` **character for character**.

### 3. Run under PM2

```bash
npm install -g pm2
pm2 start server/index.js --name html-md-base
pm2 save
```

### 4. Nginx reverse proxy

```nginx
server {
    listen 80;
    server_name your-domain;
    # add 443 + forced redirect if you have a certificate

    client_max_body_size 220m;   # project limit is 200MB + headroom

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

> The proxy headers must be passed through correctly: the CAS callback and access-log IPs depend on `X-Forwarded-*`.

### 5. Backups

```bash
# Daily: database + uploaded files
mysqldump -u root -p html_base > backup_$(date +%F).sql
tar czf storage_$(date +%F).tar.gz storage/
```

## API Overview

| Method | Path | Description |
|------|------|------|
| GET | `/auth/login` | Redirect to login (CAS or dev login page) |
| GET | `/auth/callback` | CAS callback (ticket validation) |
| GET | `/auth/me` | Current user |
| POST | `/api/projects` | Upload & create project (multipart: files, name?, expiresIn?, visibility?, dirId?) |
| GET | `/api/projects?dirId=` | List projects in a folder |
| GET | `/api/projects/search?q=&tag=` | Global search |
| POST | `/api/projects/:id/upload` | Overwrite upload (version +1) |
| PUT | `/api/projects/:id/tags` | Set tags |
| PUT | `/api/projects/:id/visibility` | Update visibility |
| PUT | `/api/projects/:id/expires` | Update expiry |
| DELETE | `/api/projects` / `/api/projects/:id` | Batch / single delete |
| GET/POST/DELETE | `/api/dirs` | List / create / recursively delete folders |
| GET | `/api/dirs/path?id=` | Breadcrumb path |
| GET | `/s/:shortId` | Open share page (HTML passthrough / MD rendering / directory index) |
| GET | `/s/:shortId/*` | Static assets within a project |

## Security Notes

- **File-type whitelist**: only web/text content (html, css, js, md, txt, json, svg, …) plus companion images and fonts are accepted; PDF, Office documents, archives, audio/video and executables are rejected
- **Rule engine**: forbidden extensions, external script references, eval/Function, cookie exfiltration, phishing forms, hidden iframes, keyloggers, mining signatures
- **Runtime**: CSP restricts resource origins on preview pages; Markdown pages use `default-src 'none'` (scripts fully disabled); path-traversal protection
- **Access control**: `team`/`private` require a CAS session; `public` links are open to anyone — make sure the security review has passed before sharing externally

## FAQ

| Problem | Fix |
|------|------|
| CAS callback fails ticket validation | Check that `cas_callback_url` matches the URL registered on the CAS platform character for character |
| Callback URL becomes an internal IP behind the proxy | Make sure Nginx passes `X-Forwarded-Proto` / `X-Forwarded-Host` |
| Garbled Chinese filenames on upload | Already fixed server-side (latin1→utf8 restoration), nothing to do |
| Upgrading an older database | Run `sql/migrate_public_visibility.sql` and/or `sql/migrate_directories.sql` as needed |
| Full database reset | `DROP DATABASE html_base;` then re-run `sql/schema.sql` |

## License

[MIT](./LICENSE) © 2026 quanrenai.Soy
