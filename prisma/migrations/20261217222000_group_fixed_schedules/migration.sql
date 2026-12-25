ALTER TABLE `FixedSchedule` ADD COLUMN `groupId` VARCHAR(36) NULL;
CREATE INDEX `FixedSchedule_groupId_endedAt_idx` ON `FixedSchedule`(`groupId`, `endedAt`);
