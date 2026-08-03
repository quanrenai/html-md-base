-- 存量库迁移：为 visibility 增加 public 选项
-- 执行: mysql -u root html_base < sql/migrate_public_visibility.sql
USE html_base;

ALTER TABLE projects
  MODIFY COLUMN visibility ENUM('private','team','public')
  NOT NULL DEFAULT 'team'
  COMMENT '可见性: private仅自己/team团队登录/public公开免登录';
