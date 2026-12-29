ALTER TABLE `Order` ADD COLUMN `ingredientsDeductedAt` DATETIME(3) NULL;
UPDATE `Order` o
JOIN (SELECT orderId, MIN(createdAt) deductedAt FROM InventoryTransaction
      WHERE type = 'AUTO_DEDUCT' AND orderId IS NOT NULL GROUP BY orderId) d ON d.orderId = o.id
SET o.ingredientsDeductedAt = d.deductedAt;
