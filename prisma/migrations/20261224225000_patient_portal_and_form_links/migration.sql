ALTER TABLE `SystemSettings` ADD COLUMN `patientPortalEnabled` BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE `PatientFormAssignment` ADD COLUMN `publicTokenHash` VARCHAR(64) NULL;
CREATE UNIQUE INDEX `PatientFormAssignment_publicTokenHash_key` ON `PatientFormAssignment`(`publicTokenHash`);
