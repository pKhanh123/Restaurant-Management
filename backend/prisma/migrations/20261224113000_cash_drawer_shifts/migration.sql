-- Additive only. Historical vouchers stay unassigned; opening floats are not ledger receipts.
CREATE TABLE `CashDrawerShift` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `accountId` INTEGER NOT NULL,
  `openAccountId` INTEGER NULL,
  `status` ENUM('OPEN','CLOSED') NOT NULL DEFAULT 'OPEN',
  `openingFloat` BIGINT NOT NULL, `openedAt` DATETIME(3) NOT NULL,
  `openedById` INTEGER NOT NULL, `openRequestId` VARCHAR(128) NOT NULL,
  `closedAt` DATETIME(3) NULL, `closedById` INTEGER NULL,
  `closeRequestId` VARCHAR(128) NULL, `countedCash` BIGINT NULL,
  `closingReceipts` BIGINT NULL, `closingPayments` BIGINT NULL,
  `expectedAtClose` BIGINT NULL, `varianceAtClose` BIGINT NULL,
  `varianceReason` VARCHAR(500) NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `CashDrawerShift_openAccountId_key` (`openAccountId`),
  UNIQUE INDEX `CashDrawerShift_accountId_openedById_openRequestId_key` (`accountId`,`openedById`,`openRequestId`),
  INDEX `CashDrawerShift_accountId_openedAt_id_idx` (`accountId`,`openedAt`,`id`),
  CONSTRAINT `CashDrawerShift_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `FinancialAccount`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `CashDrawerShift_openedById_fkey` FOREIGN KEY (`openedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `CashDrawerShift_closedById_fkey` FOREIGN KEY (`closedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CashVoucher` ADD COLUMN `drawerShiftId` INTEGER NULL,
  ADD INDEX `CashVoucher_drawerShiftId_occurredAt_id_idx` (`drawerShiftId`,`occurredAt`,`id`),
  ADD CONSTRAINT `CashVoucher_drawerShiftId_fkey` FOREIGN KEY (`drawerShiftId`) REFERENCES `CashDrawerShift`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
