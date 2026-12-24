-- Additive versioned pricing evidence for new orders, no historical reconstruction.
CREATE TABLE `OrderPricingEvidence` (
  `orderId` INTEGER NOT NULL,
  `snapshot` JSON NOT NULL,
  PRIMARY KEY (`orderId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `OrderPricingEvidence` ADD CONSTRAINT `OrderPricingEvidence_orderId_fkey`
  FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
