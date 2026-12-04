CREATE TABLE `obme_activity` (
	`id` varchar(36) NOT NULL,
	`actorId` varchar(36),
	`action` varchar(80) NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityId` varchar(36),
	`details` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `obme_activity_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `obme_answers` (
	`id` varchar(36) NOT NULL,
	`title` varchar(200) NOT NULL,
	`year` int NOT NULL,
	`categoryId` varchar(36) NOT NULL,
	`description` text,
	`publicationType` enum('pdf','link','both') NOT NULL,
	`externalUrl` varchar(2048),
	`fileName` varchar(255),
	`pdfCiphertext` longtext,
	`pdfIv` varchar(24),
	`pdfAuthTag` varchar(32),
	`status` enum('draft','published','unpublished') NOT NULL DEFAULT 'draft',
	`publishedAt` datetime,
	`authorId` varchar(36) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `obme_answers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `obme_categories` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `obme_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `obme_categories_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `obme_sessions` (
	`id` varchar(36) NOT NULL,
	`userId` varchar(36) NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` datetime NOT NULL,
	`revokedAt` datetime,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `obme_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `obme_sessions_tokenHash_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `obme_settings` (
	`key` varchar(80) NOT NULL,
	`value` text NOT NULL,
	`updatedBy` varchar(36),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `obme_settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `obme_users` (
	`id` varchar(36) NOT NULL,
	`fullName` varchar(180) NOT NULL,
	`username` varchar(48) NOT NULL,
	`email` varchar(320),
	`passwordHash` varchar(220) NOT NULL,
	`role` enum('rm_vision','banca','admin') NOT NULL,
	`status` enum('active','blocked','disabled','banned') NOT NULL DEFAULT 'active',
	`mustChangePassword` boolean NOT NULL DEFAULT false,
	`permissions` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp,
	CONSTRAINT `obme_users_id` PRIMARY KEY(`id`),
	CONSTRAINT `obme_users_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
CREATE INDEX `obme_activity_created_idx` ON `obme_activity` (`createdAt`);--> statement-breakpoint
CREATE INDEX `obme_answers_year_status_idx` ON `obme_answers` (`year`,`status`);--> statement-breakpoint
CREATE INDEX `obme_answers_category_idx` ON `obme_answers` (`categoryId`);--> statement-breakpoint
CREATE INDEX `obme_answers_author_idx` ON `obme_answers` (`authorId`);--> statement-breakpoint
CREATE INDEX `obme_sessions_user_idx` ON `obme_sessions` (`userId`);