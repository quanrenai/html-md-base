-- 存量库迁移：新增目录功能
-- 执行: mysql -u root html_base < sql/migrate_directories.sql
USE html_base;

CREATE TABLE IF NOT EXISTS directories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED DEFAULT NULL,
  name        VARCHAR(256) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_parent (user_id, parent_id),
  CONSTRAINT fk_dir_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_dir_parent FOREIGN KEY (parent_id) REFERENCES directories(id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE projects
  ADD COLUMN dir_id INT UNSIGNED DEFAULT NULL COMMENT '所属目录，空为根目录' AFTER user_id,
  ADD KEY idx_dir (dir_id),
  ADD CONSTRAINT fk_project_dir FOREIGN KEY (dir_id) REFERENCES directories(id) ON DELETE SET NULL;
