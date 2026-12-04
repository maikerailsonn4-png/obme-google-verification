import "dotenv/config";
import mysql from "mysql2/promise";

const uri = process.env.DATABASE_URL;
if (!uri) throw new Error("DATABASE_URL não configurada.");

const connection = await mysql.createConnection(uri);
try {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS obme_exam_attempts (
      id varchar(36) NOT NULL PRIMARY KEY,
      level enum('1','2','3') NOT NULL,
      tokenHash varchar(64) NOT NULL UNIQUE,
      participantCiphertext longtext NOT NULL,
      participantIv varchar(24) NOT NULL,
      participantAuthTag varchar(32) NOT NULL,
      answers longtext NOT NULL,
      startedAt datetime NOT NULL,
      deadlineAt datetime NOT NULL,
      submittedAt datetime NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY obme_exam_attempt_level_deadline_idx (level, deadlineAt),
      KEY obme_exam_attempt_submitted_idx (submittedAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS obme_exam_calculation_files (
      id varchar(36) NOT NULL PRIMARY KEY,
      attemptId varchar(36) NOT NULL,
      storageKey varchar(512) NOT NULL,
      fileName varchar(180) NOT NULL,
      mediaType varchar(40) NOT NULL,
      byteSize int NOT NULL,
      iv varchar(24) NOT NULL,
      authTag varchar(32) NOT NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY obme_exam_calculation_attempt_idx (attemptId, createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log("Migration OBME de provas e anexos aplicada com segurança idempotente.");
} finally {
  await connection.end();
}
