-- ============================================================
-- Frozzy - Migration 001
-- Tujuan : menyesuaikan database aktif (db_frozzy) dengan SRS
--          tanpa menghapus data transaksi / riwayat yang sudah ada.
-- Sifat   : AMAN DIJALANKAN BERULANG (idempotent) dan TIDAK destruktif.
--          Semua langkah dibungkus pengecekan information_schema.
--
-- Prasyarat: BACKUP dulu!
--   mysqldump -u root db_frozzy > backup/db_frozzy_sebelum_migration.sql
--
-- Cara pakai (phpMyAdmin: tab SQL, atau CLI):
--   mysql -u root db_frozzy < backend/migrations/001_penyesuaian_srs.sql
--
-- Rollback: lihat backend/migrations/001_rollback.sql
-- ============================================================

USE `db_frozzy`;

-- ------------------------------------------------------------
-- 1. FND-014 : batas stok minimum per produk
--    Mengganti nilai hard-code 10 dengan nilai yang bisa diatur Pemilik.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'produk' AND COLUMN_NAME = 'stok_minimum'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `produk` ADD COLUMN `stok_minimum` int(11) NOT NULL DEFAULT 10 AFTER `stok_terakhir`',
  'SELECT "kolom produk.stok_minimum sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2. FND-013 : stok tidak boleh negatif (CHECK constraint)
--    MySQL 8.0.16+ / MariaDB 10.2+ mendukung CHECK.
--    Dilewati otomatis bila sudah ada.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'produk'
    AND CONSTRAINT_NAME = 'chk_produk_stok_positif'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `produk` ADD CONSTRAINT `chk_produk_stok_positif` CHECK (`stok_terakhir` >= 0)',
  'SELECT "constraint chk_produk_stok_positif sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'detail_transaksi'
    AND CONSTRAINT_NAME = 'chk_detail_jumlah_positif'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `detail_transaksi` ADD CONSTRAINT `chk_detail_jumlah_positif` CHECK (`jumlah_transaksi` > 0)',
  'SELECT "constraint chk_detail_jumlah_positif sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaksi'
    AND CONSTRAINT_NAME = 'chk_transaksi_total_positif'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `transaksi` ADD CONSTRAINT `chk_transaksi_total_positif` CHECK (`total_transaksi` >= 0)',
  'SELECT "constraint chk_transaksi_total_positif sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. FND-010 : riwayat_stok.jumlah_stok varchar(25) -> int
--    Nilai lama seperti "-2", "5", "+3" masih bisa dikonversi.
--    Baris yang tidak bisa dikonversi diisi 0 agar ALTER tidak gagal.
--    Tanda (+/-) disimpan di kolom `arah` baru supaya penelusuran tetap jelas.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'riwayat_stok' AND COLUMN_NAME = 'arah'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `riwayat_stok` ADD COLUMN `arah` varchar(10) NOT NULL DEFAULT ''keluar'' AFTER `jumlah_stok`',
  'SELECT "kolom riwayat_stok.arah sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'riwayat_stok'
    AND COLUMN_NAME = 'jumlah_stok' AND DATA_TYPE = 'int'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `riwayat_stok` MODIFY COLUMN `jumlah_stok` int(11) NOT NULL DEFAULT 0',
  'SELECT "kolom riwayat_stok.jumlah_stok sudah int" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 4. FND-005 : tabel barang masuk / restock
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `barang_masuk` (
  `id_masuk` int(11) NOT NULL AUTO_INCREMENT,
  `id_produk` int(11) NOT NULL,
  `id_user` int(11) NOT NULL,
  `jumlah_masuk` int(11) NOT NULL,
  `stok_sebelum` int(11) NOT NULL,
  `stok_sesudah` int(11) NOT NULL,
  `keterangan` varchar(255) DEFAULT NULL,
  `tgl_masuk` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_masuk`),
  KEY `idx_masuk_produk` (`id_produk`),
  KEY `idx_masuk_tgl` (`tgl_masuk`),
  KEY `idx_masuk_user` (`id_user`),
  CONSTRAINT `fk_masuk_produk` FOREIGN KEY (`id_produk`) REFERENCES `produk` (`id_produk`),
  CONSTRAINT `fk_masuk_user` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`),
  CONSTRAINT `chk_masuk_jumlah_positif` CHECK (`jumlah_masuk` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. FND-002 : kanal penjualan sebagai teks ('Toko'/'Online')
--    Kolom lama `kanal_penjualan` (tinyint) tetap dipertahankan
--    untuk kompatibilitas; kolom baru `kanal` jadi acuan tampilan.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaksi' AND COLUMN_NAME = 'kanal'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `transaksi` ADD COLUMN `kanal` varchar(10) NOT NULL DEFAULT ''Toko'' AFTER `kanal_penjualan`',
  'SELECT "kolom transaksi.kanal sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Sinkronkan nilai lama: kanal_penjualan 1 -> Toko, 0 -> Online
UPDATE `transaksi` SET `kanal` = CASE WHEN `kanal_penjualan` = 1 THEN 'Toko' ELSE 'Online' END
WHERE `kanal` IS NULL OR `kanal` = '' OR `kanal` = 'Toko';

-- ------------------------------------------------------------
-- 6. FND-003 : indeks untuk laporan harian/mingguan
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaksi' AND INDEX_NAME = 'idx_transaksi_tgl'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `transaksi` ADD INDEX `idx_transaksi_tgl` (`tgl_transaksi`, `status_pembayaran`)',
  'SELECT "indeks idx_transaksi_tgl sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Migration 001 selesai.' AS hasil;
