ALTER TABLE `obme_registrations` ADD `editionSlug` varchar(60);
--> statement-breakpoint
CREATE INDEX `obme_registrations_edition_created_idx` ON `obme_registrations` (`editionSlug`,`createdAt`);
