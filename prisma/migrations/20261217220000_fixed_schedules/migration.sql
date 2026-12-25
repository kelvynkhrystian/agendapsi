-- AlterTable
ALTER TABLE `Appointment` ADD COLUMN `fixedScheduleId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `FixedSchedule` (
    `id` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `serviceId` VARCHAR(191) NOT NULL,
    `startsOn` VARCHAR(10) NOT NULL,
    `nextOn` VARCHAR(10) NOT NULL,
    `startTime` VARCHAR(5) NOT NULL,
    `timezone` VARCHAR(64) NOT NULL,
    `durationMinutes` INTEGER NOT NULL,
    `modality` ENUM('PRESENTIAL', 'ONLINE', 'BOTH') NOT NULL,
    `billingFrequency` ENUM('PER_SESSION', 'WEEKLY', 'MONTHLY') NOT NULL,
    `endedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FixedSchedule_endedAt_nextOn_idx`(`endedAt`, `nextOn`),
    INDEX `FixedSchedule_patientId_idx`(`patientId`),
    INDEX `FixedSchedule_serviceId_idx`(`serviceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Appointment_fixedScheduleId_startAt_idx` ON `Appointment`(`fixedScheduleId`, `startAt`);

-- AddForeignKey
ALTER TABLE `Appointment` ADD CONSTRAINT `Appointment_fixedScheduleId_fkey` FOREIGN KEY (`fixedScheduleId`) REFERENCES `FixedSchedule`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FixedSchedule` ADD CONSTRAINT `FixedSchedule_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FixedSchedule` ADD CONSTRAINT `FixedSchedule_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `Service`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

