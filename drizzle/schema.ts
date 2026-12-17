import {
  boolean,
  datetime,
  index,
  int,
  longtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/** Existing template table retained for additive migration compatibility. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** Application-owned accounts; roles are always checked in server procedures. */
export const obmeUsers = mysqlTable("obme_users", {
  id: varchar("id", { length: 36 }).primaryKey(),
  fullName: varchar("fullName", { length: 180 }).notNull(),
  username: varchar("username", { length: 320 }).notNull().unique(),
  email: varchar("email", { length: 320 }),
  passwordHash: varchar("passwordHash", { length: 220 }).notNull(),
  role: mysqlEnum("role", ["rm_vision", "banca", "admin", "participant"]).notNull(),
  status: mysqlEnum("status", ["active", "blocked", "disabled", "banned"]).default("active").notNull(),
  mustChangePassword: boolean("mustChangePassword").default(false).notNull(),
  permissions: text("permissions"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn"),
});

export const obmeSessions = mysqlTable(
  "obme_sessions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("userId", { length: 36 }).notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
    expiresAt: datetime("expiresAt").notNull(),
    revokedAt: datetime("revokedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  },
  (table) => [index("obme_sessions_user_idx").on(table.userId)],
);

export const obmeCategories = mysqlTable("obme_categories", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  sortOrder: int("sortOrder").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const obmeAnswers = mysqlTable(
  "obme_answers",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    year: int("year").notNull(),
    categoryId: varchar("categoryId", { length: 36 }).notNull(),
    description: text("description"),
    publicationType: mysqlEnum("publicationType", ["pdf", "link", "both"]).notNull(),
    externalUrl: varchar("externalUrl", { length: 2048 }),
    fileName: varchar("fileName", { length: 255 }),
    pdfCiphertext: longtext("pdfCiphertext"),
    pdfIv: varchar("pdfIv", { length: 24 }),
    pdfAuthTag: varchar("pdfAuthTag", { length: 32 }),
    status: mysqlEnum("status", ["draft", "published", "unpublished"]).default("draft").notNull(),
    publishedAt: datetime("publishedAt"),
    authorId: varchar("authorId", { length: 36 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index("obme_answers_year_status_idx").on(table.year, table.status),
    index("obme_answers_category_idx").on(table.categoryId),
    index("obme_answers_author_idx").on(table.authorId),
  ],
);

export const obmeActivity = mysqlTable(
  "obme_activity",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    actorId: varchar("actorId", { length: 36 }),
    action: varchar("action", { length: 80 }).notNull(),
    entityType: varchar("entityType", { length: 80 }).notNull(),
    entityId: varchar("entityId", { length: 36 }),
    details: text("details"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("obme_activity_created_idx").on(table.createdAt)],
);

export const obmeSettings = mysqlTable("obme_settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: text("value").notNull(),
  updatedBy: varchar("updatedBy", { length: 36 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Participant PII is kept only in an authenticated-encryption payload. */
export const obmeRegistrations = mysqlTable(
  "obme_registrations",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    protocol: varchar("protocol", { length: 40 }).notNull().unique(),
    payloadCiphertext: longtext("payloadCiphertext").notNull(),
    payloadIv: varchar("payloadIv", { length: 24 }).notNull(),
    payloadAuthTag: varchar("payloadAuthTag", { length: 32 }).notNull(),
    cpfFingerprint: varchar("cpfFingerprint", { length: 64 }).unique(),
    editionSlug: varchar("editionSlug", { length: 60 }),
    status: mysqlEnum("status", ["received", "pending", "confirmed", "cancelled"]).default("received").notNull(),
    privacyNoticeVersion: varchar("privacyNoticeVersion", { length: 32 }).notNull(),
    privacyAcceptedAt: datetime("privacyAcceptedAt").notNull(),
    termsVersion: varchar("termsVersion", { length: 32 }),
    termsAcceptedAt: datetime("termsAcceptedAt"),
    guardianConsentAt: datetime("guardianConsentAt"),
    guardianConsentVersion: varchar("guardianConsentVersion", { length: 32 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("obme_registrations_status_idx").on(table.status), index("obme_registrations_created_idx").on(table.createdAt), index("obme_registrations_edition_created_idx").on(table.editionSlug, table.createdAt)],
);

/** Public privacy-rights requests; all identifying content is encrypted at rest. */
export const obmePrivacyRequests = mysqlTable(
  "obme_privacy_requests",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    requestNumber: varchar("requestNumber", { length: 40 }).notNull().unique(),
    payloadCiphertext: longtext("payloadCiphertext").notNull(),
    payloadIv: varchar("payloadIv", { length: 24 }).notNull(),
    payloadAuthTag: varchar("payloadAuthTag", { length: 32 }).notNull(),
    status: mysqlEnum("status", ["received", "in_progress", "completed"]).default("received").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("obme_privacy_requests_status_idx").on(table.status), index("obme_privacy_requests_created_idx").on(table.createdAt)],
);

/** Persistent, server-timed public exam attempts; identity is encrypted at rest. */
export const obmeExamAttempts = mysqlTable(
  "obme_exam_attempts",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    level: mysqlEnum("level", ["1", "2", "3"]).notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
    participantCiphertext: longtext("participantCiphertext").notNull(),
    participantIv: varchar("participantIv", { length: 24 }).notNull(),
    participantAuthTag: varchar("participantAuthTag", { length: 32 }).notNull(),
    answers: longtext("answers").notNull(),
    startedAt: datetime("startedAt").notNull(),
    deadlineAt: datetime("deadlineAt").notNull(),
    submittedAt: datetime("submittedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("obme_exam_attempt_level_deadline_idx").on(table.level, table.deadlineAt), index("obme_exam_attempt_submitted_idx").on(table.submittedAt)],
);

/** Private, encrypted participant calculation files linked to an exam attempt. */
export const obmeExamCalculationFiles = mysqlTable(
  "obme_exam_calculation_files",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    attemptId: varchar("attemptId", { length: 36 }).notNull(),
    storageKey: varchar("storageKey", { length: 512 }).notNull(),
    fileName: varchar("fileName", { length: 180 }).notNull(),
    mediaType: varchar("mediaType", { length: 40 }).notNull(),
    byteSize: int("byteSize").notNull(),
    iv: varchar("iv", { length: 24 }).notNull(),
    authTag: varchar("authTag", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("obme_exam_calculation_attempt_idx").on(table.attemptId, table.createdAt)],
);

export const obmeDocumentEditions = mysqlTable(
  "obme_document_editions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: varchar("createdBy", { length: 36 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("obme_doc_editions_slug_uq").on(table.slug),
    index("obme_doc_editions_active_idx").on(table.active, table.name),
  ],
);

export const obmeDocumentLevels = mysqlTable(
  "obme_document_levels",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: varchar("createdBy", { length: 36 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("obme_doc_levels_slug_uq").on(table.slug),
    index("obme_doc_levels_active_idx").on(table.active, table.sortOrder),
  ],
);

export const obmeDocuments = mysqlTable(
  "obme_documents",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    type: mysqlEnum("type", ["proof", "answer_key"]).notNull(),
    editionId: varchar("editionId", { length: 36 }).notNull(),
    levelId: varchar("levelId", { length: 36 }).notNull(),
    title: varchar("title", { length: 240 }).notNull(),
    description: text("description"),
    fileName: varchar("fileName", { length: 255 }),
    mediaType: varchar("mediaType", { length: 120 }),
    byteSize: int("byteSize"),
    fileCiphertext: longtext("fileCiphertext"),
    fileIv: varchar("fileIv", { length: 24 }),
    fileAuthTag: varchar("fileAuthTag", { length: 32 }),
    status: mysqlEnum("status", ["draft", "published", "unpublished"]).default("draft").notNull(),
    publishedSlot: varchar("publishedSlot", { length: 100 }),
    createdBy: varchar("createdBy", { length: 36 }).notNull(),
    updatedBy: varchar("updatedBy", { length: 36 }).notNull(),
    publishedBy: varchar("publishedBy", { length: 36 }),
    publishedAt: datetime("publishedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("obme_documents_slot_uq").on(table.publishedSlot),
    index("obme_documents_route_status_idx").on(table.type, table.editionId, table.levelId, table.status),
    index("obme_documents_author_status_idx").on(table.createdBy, table.status),
    index("obme_documents_updated_idx").on(table.updatedAt),
  ],
);

/** Encrypted participant result profile and temporary credential export state. */
export const obmePortalProfiles = mysqlTable(
  "obme_portal_profiles",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("userId", { length: 36 }).notNull().unique(),
    nameFingerprint: varchar("nameFingerprint", { length: 64 }).notNull(),
    payloadCiphertext: longtext("payloadCiphertext").notNull(),
    payloadIv: varchar("payloadIv", { length: 24 }).notNull(),
    payloadAuthTag: varchar("payloadAuthTag", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("obme_portal_name_lookup_idx").on(table.nameFingerprint)],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type ObmeUser = typeof obmeUsers.$inferSelect;
export type ObmePortalProfile = typeof obmePortalProfiles.$inferSelect;
