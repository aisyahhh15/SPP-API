-- MariaDB 10.4 compatible and re-runnable. Run with spp_db selected.
-- Adds only nullable-safe/defaulted fields. Existing rows and foreign keys are retained.
DROP PROCEDURE IF EXISTS migrate_spp_integration_fields;
DELIMITER //
CREATE PROCEDURE migrate_spp_integration_fields()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
  ) THEN
    ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'tu';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students' AND COLUMN_NAME = 'payment_scheme'
  ) THEN
    ALTER TABLE students ADD COLUMN payment_scheme VARCHAR(30) NOT NULL DEFAULT 'Reguler';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs' AND COLUMN_NAME = 'scheme'
  ) THEN
    ALTER TABLE spp_tariffs ADD COLUMN scheme VARCHAR(30) NOT NULL DEFAULT 'Reguler';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions' AND COLUMN_NAME = 'method'
  ) THEN
    ALTER TABLE transactions ADD COLUMN method VARCHAR(30) NOT NULL DEFAULT 'Tunai';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs'
      AND INDEX_NAME = 'uq_spp_tariffs_school_year_scheme'
  ) THEN
    ALTER TABLE spp_tariffs
      ADD UNIQUE KEY uq_spp_tariffs_school_year_scheme (school_year, scheme);
  END IF;

  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs'
      AND INDEX_NAME = 'uq_spp_tariffs_school_year'
  ) THEN
    ALTER TABLE spp_tariffs DROP INDEX uq_spp_tariffs_school_year;
  END IF;
END//
DELIMITER ;

CALL migrate_spp_integration_fields();
DROP PROCEDURE migrate_spp_integration_fields;
