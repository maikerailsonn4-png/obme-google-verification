CREATE TABLE IF NOT EXISTS `obme_document_editions` (
  `id` varchar(36) NOT NULL,
  `name` varchar(120) NOT NULL,
  `slug` varchar(120) NOT NULL,
  `active` boolean NOT NULL DEFAULT true,
  `createdBy` varchar(36) NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `obme_doc_editions_slug_uq` (`slug`),
  KEY `obme_doc_editions_active_idx` (`active`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `obme_document_levels` (
  `id` varchar(36) NOT NULL,
  `name` varchar(100) NOT NULL,
  `slug` varchar(120) NOT NULL,
  `sortOrder` int NOT NULL DEFAULT 0,
  `active` boolean NOT NULL DEFAULT true,
  `createdBy` varchar(36) NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `obme_doc_levels_slug_uq` (`slug`),
  KEY `obme_doc_levels_active_idx` (`active`, `sortOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `obme_documents` (
  `id` varchar(36) NOT NULL,
  `type` enum('proof','answer_key') NOT NULL,
  `editionId` varchar(36) NOT NULL,
  `levelId` varchar(36) NOT NULL,
  `title` varchar(240) NOT NULL,
  `description` text,
  `fileName` varchar(255),
  `mediaType` varchar(120),
  `byteSize` int,
  `fileCiphertext` longtext,
  `fileIv` varchar(24),
  `fileAuthTag` varchar(32),
  `status` enum('draft','published','unpublished') NOT NULL DEFAULT 'draft',
  `publishedSlot` varchar(100),
  `createdBy` varchar(36) NOT NULL,
  `updatedBy` varchar(36) NOT NULL,
  `publishedBy` varchar(36),
  `publishedAt` datetime,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `obme_documents_slot_uq` (`publishedSlot`),
  KEY `obme_documents_route_status_idx` (`type`, `editionId`, `levelId`, `status`),
  KEY `obme_documents_author_status_idx` (`createdBy`, `status`),
  KEY `obme_documents_updated_idx` (`updatedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
