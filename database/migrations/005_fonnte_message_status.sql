-- MariaDB 10.4 / MySQL compatible; additive and safe to re-run.
-- Existing wa_messages rows are retained and their status is not rewritten.
DROP PROCEDURE IF EXISTS migrate_spp_fonnte_message_status;
DELIMITER //
CREATE PROCEDURE migrate_spp_fonnte_message_status()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_request_id') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_request_id VARCHAR(64) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_message_id') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_message_id VARCHAR(64) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_message_ids') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_message_ids TEXT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_api_status') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_api_status VARCHAR(20) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_process') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_process VARCHAR(40) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_detail') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_detail VARCHAR(120) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_reason') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_reason VARCHAR(120) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_delivery_status') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_delivery_status VARCHAR(50) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_delivery_state') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_delivery_state VARCHAR(100) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='provider_state_id') THEN
    ALTER TABLE wa_messages ADD COLUMN provider_state_id VARCHAR(64) NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND COLUMN_NAME='status_updated_at') THEN
    ALTER TABLE wa_messages ADD COLUMN status_updated_at DATETIME NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='wa_messages' AND INDEX_NAME='idx_wa_messages_provider_message_id') THEN
    ALTER TABLE wa_messages ADD INDEX idx_wa_messages_provider_message_id (provider_message_id);
  END IF;
END//
DELIMITER ;

CALL migrate_spp_fonnte_message_status();
DROP PROCEDURE migrate_spp_fonnte_message_status;

CREATE TABLE IF NOT EXISTS wa_message_status_events (
  event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_hash CHAR(64) NOT NULL UNIQUE,
  provider_message_id VARCHAR(64) NULL,
  provider_state_id VARCHAR(64) NULL,
  provider_status VARCHAR(50) NULL,
  provider_state VARCHAR(100) NULL,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_wa_status_events_message_id (provider_message_id)
);
