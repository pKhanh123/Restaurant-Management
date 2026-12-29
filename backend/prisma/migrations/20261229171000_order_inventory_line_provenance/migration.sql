ALTER TABLE InventoryTransaction ADD COLUMN orderItemId INTEGER NULL;
CREATE INDEX InventoryTransaction_orderId_orderItemId_idx ON InventoryTransaction(orderId, orderItemId);
