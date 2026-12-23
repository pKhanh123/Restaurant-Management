ALTER TABLE `MenuItemIngredient`
  ADD COLUMN `yieldPercent` DOUBLE NOT NULL DEFAULT 100;

ALTER TABLE `InventoryWaste`
  ADD COLUMN `reasonCode` ENUM('ENVIRONMENT', 'SPOILAGE', 'EXPIRED', 'SPILL', 'OTHER') NOT NULL DEFAULT 'OTHER';

CREATE INDEX `InventoryWaste_reasonCode_status_wastedAt_idx`
  ON `InventoryWaste`(`reasonCode`, `status`, `wastedAt`);
