CREATE TABLE `obme_registrations` (
	`id` varchar(36) NOT NULL,
	`protocol` varchar(40) NOT NULL,
	`payloadCiphertext` longtext NOT NULL,
	`payloadIv` varchar(24) NOT NULL,
	`payloadAuthTag` varchar(32) NOT NULL,
	`cpfFingerprint` varchar(64) NOT NULL,
	`status` enum('received','pending','confirmed','cancelled') NOT NULL DEFAULT 'received',
	`privacyNoticeVersion` varchar(32) NOT NULL,
	`privacyAcceptedAt` datetime NOT NULL,
	`guardianConsentAt` datetime,
	`guardianConsentVersion` varchar(32),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `obme_registrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `obme_registrations_protocol_unique` UNIQUE(`protocol`),
	CONSTRAINT `obme_registrations_cpfFingerprint_unique` UNIQUE(`cpfFingerprint`)
);
--> statement-breakpoint
CREATE INDEX `obme_registrations_status_idx` ON `obme_registrations` (`status`);--> statement-breakpoint
CREATE INDEX `obme_registrations_created_idx` ON `obme_registrations` (`createdAt`);
