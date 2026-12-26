CREATE TABLE `BookingRequest` (
    `id` VARCHAR(191) NOT NULL,
    `fullName` TEXT NOT NULL,
    `phone` TEXT NOT NULL,
    `serviceId` VARCHAR(191) NULL,
    `serviceName` TEXT NOT NULL,
    `modality` ENUM('PRESENTIAL', 'ONLINE', 'BOTH') NOT NULL,
    `requestedStartAt` DATETIME(3) NOT NULL,
    `proposedStartAt` DATETIME(3) NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'DECLINED') NOT NULL DEFAULT 'PENDING',
    `appointmentId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,

    UNIQUE INDEX `BookingRequest_appointmentId_key`(`appointmentId`),
    INDEX `BookingRequest_status_requestedStartAt_idx`(`status`, `requestedStartAt`),
    INDEX `BookingRequest_serviceId_idx`(`serviceId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `BookingRequest_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `Service`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `BookingRequest_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `Appointment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
