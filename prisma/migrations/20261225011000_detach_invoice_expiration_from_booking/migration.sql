ALTER TABLE `Payment` ADD COLUMN `keepsAppointmentReserved` BOOLEAN NOT NULL DEFAULT false;

UPDATE `Payment` p
JOIN `Appointment` a ON a.id = p.appointmentId
SET p.keepsAppointmentReserved = true
WHERE a.fixedScheduleId IS NOT NULL;

INSERT INTO `Payment` (`id`, `appointmentId`, `patientId`, `amountCents`, `status`, `method`, `isSimulated`, `keepsAppointmentReserved`, `createdAt`, `updatedAt`)
SELECT UUID(), a.id, a.patientId, s.priceCents, 'PENDING', 'IN_PERSON', false, true, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
FROM `Appointment` a
JOIN `FixedSchedule` f ON f.id = a.fixedScheduleId
JOIN `Service` s ON s.id = a.serviceId
LEFT JOIN `Payment` p ON p.appointmentId = a.id
WHERE p.id IS NULL AND f.endedAt IS NULL AND f.billingFrequency = 'PER_SESSION'
  AND a.status IN ('CONFIRMED', 'PENDING_CONFIRMATION') AND a.startAt > UTC_TIMESTAMP(3)
  AND s.priceCents > 0 AND s.isFree = false;
