-- =====================================================================
-- HTML-Base 数据库初始化脚本（完整版）
-- 适用：MySQL 8.0+
-- 用法：mysql -u root -p < sql/schema.sql
-- 说明：脚本幂等，可重复执行（IF NOT EXISTS + INSERT IGNORE）。
--       如需彻底重置，先手动执行：DROP DATABASE html_base;
-- =====================================================================

CREATE DATABASE IF NOT EXISTS html_base
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE html_base;

-- ---------------------------------------------------------------------
-- 1. 系统配置表
--    CAS / LLM 等运行配置全部存于此表，改库即生效，无需重启服务
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sys_configs (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  config_key   VARCHAR(128) NOT NULL,
  config_value TEXT NOT NULL,
  description  VARCHAR(256) DEFAULT NULL,
  UNIQUE KEY uk_config_key (config_key)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. 用户表（CAS 登录或 dev 模式登录时自动创建）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cas_id      VARCHAR(128) NOT NULL COMMENT 'CAS 学工号；dev 模式为 dev_<用户名>',
  username    VARCHAR(128) NOT NULL COMMENT '显示名',
  email       VARCHAR(256) DEFAULT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_cas_id (cas_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. 目录表（支持嵌套，parent_id 为空表示位于根目录）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS directories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED DEFAULT NULL,
  name        VARCHAR(256) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_parent (user_id, parent_id),
  CONSTRAINT fk_dir_user   FOREIGN KEY (user_id)   REFERENCES users(id),
  CONSTRAINT fk_dir_parent FOREIGN KEY (parent_id) REFERENCES directories(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. 项目表（一次上传 = 一个项目）
--    visibility: private 仅自己 / team 团队登录可见 / public 公开免登录
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  short_id        VARCHAR(8) NOT NULL COMMENT 'nanoid 短链，访问地址 /s/{short_id}',
  user_id         INT UNSIGNED NOT NULL,
  dir_id          INT UNSIGNED DEFAULT NULL COMMENT '所属目录，空为根目录',
  name            VARCHAR(256) NOT NULL COMMENT '项目名称',
  entry_file      VARCHAR(512) DEFAULT NULL COMMENT '入口文件相对路径（html/md）',
  total_size      BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '总字节数',
  file_count      INT UNSIGNED NOT NULL DEFAULT 0,
  access_count    INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '访问次数',
  current_version INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '当前版本号',
  status          ENUM('active','deleted') NOT NULL DEFAULT 'active',
  review_status   ENUM('pending','passed','blocked') NOT NULL DEFAULT 'pending',
  visibility      ENUM('private','team','public') NOT NULL DEFAULT 'team',
  expires_at      DATETIME DEFAULT NULL COMMENT '过期时间，NULL 为永久',
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_short_id (short_id),
  KEY idx_user_status (user_id, status),
  KEY idx_dir (dir_id),
  KEY idx_expires (expires_at, status),
  CONSTRAINT fk_project_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_project_dir  FOREIGN KEY (dir_id)  REFERENCES directories(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. 文件表（项目内的每个文件，保留相对目录结构）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS files (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  INT UNSIGNED NOT NULL,
  rel_path    VARCHAR(1024) NOT NULL COMMENT '相对路径，如 css/style.css',
  mime_type   VARCHAR(128) NOT NULL,
  size        BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_project (project_id),
  CONSTRAINT fk_file_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. 项目版本表（覆盖上传时保留历史版本快照）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_versions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  INT UNSIGNED NOT NULL,
  version     INT UNSIGNED NOT NULL DEFAULT 1,
  storage_id  VARCHAR(8) NOT NULL COMMENT '该版本文件的存储目录名',
  entry_file  VARCHAR(512) DEFAULT NULL,
  total_size  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  file_count  INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_project (project_id),
  UNIQUE KEY uk_project_version (project_id, version),
  CONSTRAINT fk_version_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. 标签表 & 项目-标签关联表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tags (
  id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(64) NOT NULL,
  UNIQUE KEY uk_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_tags (
  project_id INT UNSIGNED NOT NULL,
  tag_id     INT UNSIGNED NOT NULL,
  PRIMARY KEY (project_id, tag_id),
  CONSTRAINT fk_pt_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_tag     FOREIGN KEY (tag_id)     REFERENCES tags(id)     ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. 审查日志表（规则引擎 + LLM 审查命中记录）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS review_logs (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  INT UNSIGNED NOT NULL,
  source      ENUM('rule','llm') NOT NULL DEFAULT 'rule',
  rule_id     VARCHAR(64) NOT NULL COMMENT '规则标识或 LLM 问题类型',
  severity    ENUM('info','warning','blocked') NOT NULL,
  detail      TEXT COMMENT '命中详情',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_project (project_id),
  CONSTRAINT fk_review_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. 访问日志表（公开访问时 user_id 为空）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS access_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED DEFAULT NULL COMMENT '访问者，匿名访问为空',
  ip          VARCHAR(45) DEFAULT NULL,
  user_agent  VARCHAR(512) DEFAULT NULL,
  accessed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_project_time (project_id, accessed_at),
  CONSTRAINT fk_access_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- 种子配置（INSERT IGNORE：已存在的键不覆盖，保留现场修改）
-- =====================================================================

-- CAS 统一身份认证（金智）配置
-- 部署到新环境时，仅需修改 cas_callback_url / server_name / frontend_origin 三条
INSERT IGNORE INTO sys_configs (config_key, config_value, description) VALUES
  ('cas_server_url_prefix', 'https://authserver.hcc.edu.cn/authserver', 'CAS 服务地址前缀'),
  ('cas_login_url',         'https://authserver.hcc.edu.cn/authserver/login', 'CAS 登录页'),
  ('cas_validate_path',     '/serviceValidate', 'Ticket 验证路径'),
  ('cas_callback_url',      'http://localhost:3000/auth/callback', '完整回调地址（须与 CAS 平台登记完全一致）'),
  ('server_name',           'localhost:3000', '服务域名'),
  ('frontend_origin',       'http://localhost:3000', '前端域名');

-- LLM 内容审查配置（llm_api_url 为空则跳过 LLM 审查，仅走规则引擎）
INSERT IGNORE INTO sys_configs (config_key, config_value, description) VALUES
  ('llm_api_url', '', 'LLM API 地址（OpenAI 兼容），为空则跳过'),
  ('llm_api_key', '', 'LLM API Key'),
  ('llm_model',   'gpt-4o-mini', 'LLM 模型名称');
