CREATE TABLE `obme_privacy_requests` (
	`id` varchar(36) NOT NULL,
	`requestNumber` varchar(40) NOT NULL,
	`payloadCiphertext` longtext NOT NULL,
	`payloadIv` varchar(24) NOT NULL,
	`payloadAuthTag` varchar(32) NOT NULL,
	`status` enum('received','in_progress','completed') NOT NULL DEFAULT 'received',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `obme_privacy_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `obme_privacy_requests_requestNumber_unique` UNIQUE(`requestNumber`)
);
--> statement-breakpoint
ALTER TABLE `obme_registrations` ADD `termsVersion` varchar(32);--> statement-breakpoint
ALTER TABLE `obme_registrations` ADD `termsAcceptedAt` datetime;--> statement-breakpoint
CREATE INDEX `obme_privacy_requests_status_idx` ON `obme_privacy_requests` (`status`);--> statement-breakpoint
CREATE INDEX `obme_privacy_requests_created_idx` ON `obme_privacy_requests` (`createdAt`);