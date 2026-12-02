-- Result documents uploaded by administrators, one row per file.
--
-- The legacy `results` table holds the school's structured score rows and is
-- never modified by the admin app. This table is for scanned result slips /
-- certificates that an administrator uploads from a student's profile.
--
-- Files are stored in MySQL so the feature works on the serverless deployment
-- without an external object store. Uploads are capped at 4 MB by the API
-- (Vercel's request-body limit is ~4.5 MB), so LONGBLOB is ample.

CREATE TABLE IF NOT EXISTS `result_uploads` (
  `id` int NOT NULL AUTO_INCREMENT,
  `student_id` int NOT NULL,
  `title` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `exam_date` date DEFAULT NULL,
  `file_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `mime_type` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `file_size` int unsigned NOT NULL,
  `file_data` longblob NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_result_uploads_student` (`student_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
