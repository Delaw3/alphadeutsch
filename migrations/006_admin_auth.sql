-- ============================================================
-- 006_admin_auth.sql
--
-- APPROVED and APPLIED to the LOCAL `alphadeutsch` database on 2026-11-27 via
-- `node scripts/run-migration.mjs` (runner skipped 000-005, applied only this
-- file, then recorded `006_admin_auth.sql` in `schema_migrations`).
-- The HOSTED/PRODUCTION database has NOT been migrated yet and still needs the
-- same two CREATE TABLE statements plus the version row.
--
-- Adds the two tables the separate admin application needs and nothing else:
--   1. admin_credentials — bcrypt hash created on the first mobile admin login.
--                          `stud2022.killer` (legacy MD5-shaped hash used by the
--                          existing PHP portal) is NEVER read into, copied to,
--                          or updated by this table.
--   2. admin_sessions   — administrator sessions, deliberately separate from the
--                          student `sessions` table (which has a foreign key to
--                          `users.id`, and administrators are not `users` rows).
--
-- Guarantees:
--   * No ALTER / UPDATE / DELETE on any existing table or record.
--   * No data migration, no seeding, no destructive statement.
--   * Additive only; both statements are idempotent (`IF NOT EXISTS`).
--
-- Why there is no FOREIGN KEY to `stud2022`:
--   `stud2022` is InnoDB/CHARSET=latin1 while these tables are utf8mb4; coupling
--   them risks ER_CHARACTER_SET_MISMATCH and would tie the production legacy
--   table to the new app. Referential integrity is enforced by joining on the
--   integer `stud2022.id` inside the admin queries instead.
--
-- Rollback (only if this feature is abandoned):
--   DROP TABLE IF EXISTS `admin_sessions`;
--   DROP TABLE IF EXISTS `admin_credentials`;
--   DELETE FROM `schema_migrations` WHERE `version` = '006_admin_auth.sql';
--
-- Verify afterwards (read-only):
--   SHOW CREATE TABLE `admin_credentials`;
--   SHOW CREATE TABLE `admin_sessions`;
--   SELECT COUNT(*) FROM `stud2022` WHERE `adminlevel` = 'Yes';   -- unchanged (5)
-- ============================================================

CREATE TABLE IF NOT EXISTS `admin_credentials` (
  `stud2022_id`   int          NOT NULL COMMENT 'stud2022.id of an administrator (adminlevel=Yes, status=Active)',
  `password_hash` varchar(255) NULL     COMMENT 'bcrypt cost 12; NULL until the first admin login migrates the legacy hash',
  `hash_algo`     varchar(20)  NOT NULL DEFAULT 'bcrypt',
  `migrated_at`   datetime     NULL     COMMENT 'set once, when password_hash was first written',
  `failed_logins` int          NOT NULL DEFAULT 0,
  `locked_until`  datetime     NULL,
  `created_at`    timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`stud2022_id`),
  KEY `idx_admin_credentials_locked` (`locked_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_sessions` (
  `id`           bigint       NOT NULL AUTO_INCREMENT,
  `stud2022_id`  int          NOT NULL COMMENT 'stud2022.id resolved server-side from the token; never supplied by a client',
  `token_hash`   char(64)     NOT NULL COMMENT 'SHA-256 of the opaque session token; the token itself is never stored',
  `expires_at`   datetime     NOT NULL COMMENT 'absolute 12-hour lifetime',
  `created_at`   timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_seen_at` timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `request_ip`   varchar(64)  NULL,
  `user_agent`   varchar(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admin_sessions_token` (`token_hash`),
  KEY `idx_admin_sessions_admin` (`stud2022_id`),
  KEY `idx_admin_sessions_expiry` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
