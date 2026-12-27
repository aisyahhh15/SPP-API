-- Adds stable public transaction numbers without changing internal transaction IDs.
-- Backfill order: transaction_date, created_at, then internal id.
CREATE TABLE IF NOT EXISTS transaction_number_sequences (
  transaction_month CHAR(6) NOT NULL PRIMARY KEY,
  last_number SMALLINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS migrate_spp_transaction_numbers;
DELIMITER //
CREATE PROCEDURE migrate_spp_transaction_numbers()
BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE row_id VARCHAR(64);
  DECLARE row_month CHAR(6);
  DECLARE active_month CHAR(6) DEFAULT '';
  DECLARE sequence_number INT DEFAULT 0;
  DECLARE transaction_cursor CURSOR FOR
    SELECT id, DATE_FORMAT(transaction_date, '%Y%m')
    FROM transactions
    ORDER BY transaction_date ASC, created_at ASC, id ASC;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;

  IF EXISTS (
    SELECT 1 FROM transactions
    GROUP BY DATE_FORMAT(transaction_date, '%Y%m')
    HAVING COUNT(*) > 999
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A transaction month exceeds the supported 999 display numbers';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions'
      AND COLUMN_NAME = 'transaction_number'
  ) THEN
    ALTER TABLE transactions ADD COLUMN transaction_number VARCHAR(14) NULL AFTER id;
  END IF;

  OPEN transaction_cursor;
  transaction_loop: LOOP
    FETCH transaction_cursor INTO row_id, row_month;
    IF done = 1 THEN LEAVE transaction_loop; END IF;
    IF row_month <> active_month THEN
      SET active_month = row_month;
      SET sequence_number = 0;
    END IF;
    SET sequence_number = sequence_number + 1;
    UPDATE transactions
      SET transaction_number = CONCAT('TRX-', row_month, '-', LPAD(sequence_number, 3, '0'))
      WHERE id = row_id;
  END LOOP;
  CLOSE transaction_cursor;

  INSERT INTO transaction_number_sequences (transaction_month, last_number)
    SELECT DATE_FORMAT(transaction_date, '%Y%m'), COUNT(*)
    FROM transactions
    GROUP BY DATE_FORMAT(transaction_date, '%Y%m')
    ON DUPLICATE KEY UPDATE last_number = VALUES(last_number);

  ALTER TABLE transactions MODIFY COLUMN transaction_number VARCHAR(14) NOT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions'
      AND INDEX_NAME = 'uq_transactions_transaction_number'
  ) THEN
    ALTER TABLE transactions ADD UNIQUE INDEX uq_transactions_transaction_number (transaction_number);
  END IF;
END//
DELIMITER ;

CALL migrate_spp_transaction_numbers();
DROP PROCEDURE migrate_spp_transaction_numbers;
