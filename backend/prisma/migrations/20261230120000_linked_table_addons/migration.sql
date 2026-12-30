ALTER TABLE `Order` ADD COLUMN `parentOrderId` INTEGER NULL;
CREATE INDEX `Order_parentOrderId_idx` ON `Order` (`parentOrderId`);
ALTER TABLE `Order` ADD CONSTRAINT `Order_parentOrderId_fkey` FOREIGN KEY (`parentOrderId`) REFERENCES `Order` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Activate the existing session columns for ongoing visits only. Never attach
-- completed, paid historical receipts by guessing which guests owned them.
-- Earlier application versions did not maintain these session columns on
-- release. Rotate them instead of trusting tokens left by previous visits.
UPDATE `DiningTable` SET `currentSessionId` = NULL;
UPDATE `DiningTable` t SET t.`currentSessionId` = UUID()
WHERE t.`status` = 'OCCUPIED'
  OR EXISTS (SELECT 1 FROM `Order` o WHERE o.`tableId` = t.`id` AND o.`status` <> 'CANCELLED'
    AND (o.`paymentStatus` IN ('UNPAID','WAITING_CONFIRMATION') OR o.`status` IN ('PENDING','PREPARING','READY')));
UPDATE `Order` o JOIN `DiningTable` t ON t.`id` = o.`tableId`
SET o.`tableSessionId` = t.`currentSessionId`
WHERE t.`currentSessionId` IS NOT NULL AND o.`status` <> 'CANCELLED'
  AND (o.`paymentStatus` IN ('UNPAID','WAITING_CONFIRMATION') OR o.`status` IN ('PENDING','PREPARING','READY'));
UPDATE `Reservation` r JOIN `DiningTable` t ON t.`id` = r.`tableId`
SET r.`tableSessionId` = t.`currentSessionId`
WHERE r.`status` = 'CHECKED_IN';
