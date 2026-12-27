-- Destructive rollback for 004_integration_fields.sql. Take and verify a fresh backup first.
-- This intentionally aborts if multiple tariff schemes now exist for one school year.
DROP PROCEDURE IF EXISTS rollback_spp_integration_fields;
DELIMITER //
CREATE PROCEDURE rollback_spp_integration_fields()
BEGIN
  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs'
      AND INDEX_NAME = 'uq_spp_tariffs_school_year_scheme'
  ) AND EXISTS (
    SELECT school_year FROM spp_tariffs GROUP BY school_year HAVING COUNT(*) > 1
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Rollback stopped: multiple tariff schemes exist for a school year';
  END IF;

  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs'
      AND INDEX_NAME = 'uq_spp_tariffs_school_year_scheme'
  ) THEN
    ALTER TABLE spp_tariffs DROP INDEX uq_spp_tariffs_school_year_scheme;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs'
      AND INDEX_NAME = 'uq_spp_tariffs_school_year'
  ) THEN
    ALTER TABLE spp_tariffs ADD UNIQUE KEY uq_spp_tariffs_school_year (school_year);
  END IF;

  IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions' AND COLUMN_NAME = 'method') THEN
    ALTER TABLE transactions DROP COLUMN method;
  END IF;
  IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'spp_tariffs' AND COLUMN_NAME = 'scheme') THEN
    ALTER TABLE spp_tariffs DROP COLUMN scheme;
  END IF;
  IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students' AND COLUMN_NAME = 'payment_scheme') THEN
    ALTER TABLE students DROP COLUMN payment_scheme;
  END IF;
  IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role') THEN
    ALTER TABLE users DROP COLUMN role;
  END IF;
END//
DELIMITER ;

CALL rollback_spp_integration_fields();
DROP PROCEDURE rollback_spp_integration_fields;
