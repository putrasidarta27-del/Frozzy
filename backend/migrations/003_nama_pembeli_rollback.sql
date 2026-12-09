-- ============================================================
-- Frozzy - Rollback Migration 003
-- Menghapus kolom `nama_pembeli` dari tabel `transaksi` jika ada.
-- ============================================================

USE `db_frozzy`;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaksi' AND COLUMN_NAME = 'nama_pembeli'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `transaksi` DROP COLUMN `nama_pembeli`',
  'SELECT "kolom transaksi.nama_pembeli sudah tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Rollback Migration 003 selesai.' AS hasil;
