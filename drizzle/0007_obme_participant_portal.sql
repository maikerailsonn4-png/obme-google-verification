ALTER TABLE `obme_users` MODIFY COLUMN `role` enum('rm_vision','banca','admin','participant') NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `obme_portal_profiles` (
  `id` varchar(36) NOT NULL,
  `userId` varchar(36) NOT NULL,
  `nameFingerprint` varchar(64) NOT NULL,
  `year` int NOT NULL,
  `level` enum('1','2','3') NOT NULL,
  `rank` int NOT NULL,
  `score` int NOT NULL,
  `medal` varchar(40) NOT NULL,
  `payloadCiphertext` longtext NOT NULL,
  `payloadIv` varchar(24) NOT NULL,
  `payloadAuthTag` varchar(32) NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `obme_portal_user_uq` (`userId`),
  UNIQUE KEY `obme_portal_edition_place_uq` (`year`,`level`,`rank`),
  KEY `obme_portal_name_lookup_idx` (`nameFingerprint`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
