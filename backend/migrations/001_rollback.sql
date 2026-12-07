-- ============================================================
-- Frozzy - Rollback Migration 001
-- Mengembalikan struktur ke keadaan sebelum 001_penyesuaian_srs.sql.
--
-- PERINGATAN: rollback menghapus data `barang_masuk` (fitur restock) dan
-- kolom `kanal`/`arah`/`stok_minimum`. Data transaksi & riwayat_stok yang
-- sudah ada TIDAK dihapus (hanya kolom barunya yang dibuang).
-- Buat backup dulu:
--   mysqldump -u root db_frozzy > backup/db_frozzy_sebelum_rollback.sql
-- ============================================================

USE `db_frozzy`;

-- 6. Hapus indeks laporan
SET @ada := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='transaksi' AND INDEX_NAME='idx_transaksi_tgl');
SET @sql := IF(@ada > 0, 'ALTER TABLE `transaksi` DROP INDEX `idx_transaksi_tgl`', 'SELECT "indeks tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. Hapus kolom kanal pada transaksi
SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='transaksi' AND COLUMN_NAME='kanal');
SET @sql := IF(@ada > 0, 'ALTER TABLE `transaksi` DROP COLUMN `kanal`', 'SELECT "kolom kanal tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Hapus tabel barang_masuk
DROP TABLE IF EXISTS `barang_masuk`;

-- 3. Kembalikan riwayat_stok.jumlah_stok ke varchar
SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='riwayat_stok' AND COLUMN_NAME='jumlah_stok' AND DATA_TYPE='int');
SET @sql := IF(@ada > 0,
  'ALTER TABLE `riwayat_stok` MODIFY COLUMN `jumlah_stok` varchar(25) NOT NULL',
  'SELECT "jumlah_stok sudah varchar" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='riwayat_stok' AND COLUMN_NAME='arah');
SET @sql := IF(@ada > 0, 'ALTER TABLE `riwayat_stok` DROP COLUMN `arah`', 'SELECT "kolom arah tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2 & 1. Hapus CHECK & kolom stok_minimum
SET @ada := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='transaksi' AND CONSTRAINT_NAME='chk_transaksi_total_positif');
SET @sql := IF(@ada > 0, 'ALTER TABLE `transaksi` DROP CONSTRAINT `chk_transaksi_total_positif`', 'SELECT "check tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='detail_transaksi' AND CONSTRAINT_NAME='chk_detail_jumlah_positif');
SET @sql := IF(@ada > 0, 'ALTER TABLE `detail_transaksi` DROP CONSTRAINT `chk_detail_jumlah_positif`', 'SELECT "check tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='produk' AND CONSTRAINT_NAME='chk_produk_stok_positif');
SET @sql := IF(@ada > 0, 'ALTER TABLE `produk` DROP CONSTRAINT `chk_produk_stok_positif`', 'SELECT "check tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='produk' AND COLUMN_NAME='stok_minimum');
SET @sql := IF(@ada > 0, 'ALTER TABLE `produk` DROP COLUMN `stok_minimum`', 'SELECT "kolom stok_minimum tidak ada" AS info');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Rollback 001 selesai.' AS hasil;
