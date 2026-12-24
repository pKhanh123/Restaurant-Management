-- Keep history NULL: existing rows have no proof of finished stock deducted/restored.
ALTER TABLE `OrderItem`
  ADD COLUMN `finishedStockHeldQuantity` INTEGER NULL,
  ADD COLUMN `finishedStockHeldAt` DATETIME(3) NULL;
ALTER TABLE `OrderReturnLine`
  ADD COLUMN `finishedStockRestoredQuantity` INTEGER NULL;
ALTER TABLE `OrderItemCancellation`
  ADD COLUMN `finishedStockRestoredQuantity` INTEGER NULL;
