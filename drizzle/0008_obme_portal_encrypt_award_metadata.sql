ALTER TABLE `obme_portal_profiles`
  DROP INDEX `obme_portal_edition_place_uq`,
  DROP COLUMN `year`,
  DROP COLUMN `level`,
  DROP COLUMN `rank`,
  DROP COLUMN `score`,
  DROP COLUMN `medal`;
