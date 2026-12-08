-- ============================================================
-- Frozzy - Rollback Migration 002
-- Mengembalikan struktur tabel `lokasi` ke keadaan sebelum
-- 002_lokasi_produk.sql.
--
-- PERINGATAN:
--   - Rollback ini TIDAK menghapus baris `lokasi` dan TIDAK menyentuh
--     tabel `produk`, `transaksi`, atau `detail_transaksi`.
--   - Yang dibuang hanya kolom tambahan, indeks, dan CHECK yang
--     ditambahkan migration 002.
--   - `nama_lokasi` (kolom asli) TIDAK diubah, jadi data produk tetap
--     menunjuk lokasi yang sama seperti semula.
--
-- Sifat: AMAN DIJALANKAN BERULANG (idempotent).
-- Backup dulu:
--   mysqldump -u root db_frozzy > backup/db_frozzy_sebelum_rollback_002.sql
-- ============================================================

USE `db_frozzy`;

-- ------------------------------------------------------------
-- 1. Hapus CHECK format kode lokasi
--    (CHECK harus dilepas sebelum kolomnya, kalau tidak MySQL/MariaDB
--     menolak DROP COLUMN)
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi'
    AND CONSTRAINT_NAME = 'chk_lokasi_kode_format'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP CONSTRAINT `chk_lokasi_kode_format`',
  'SELECT "constraint chk_lokasi_kode_format tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2. Hapus indeks (otomatis ikut hilang bersama kolomnya, tapi
--    dilepas eksplisit supaya urutannya jelas)
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND INDEX_NAME = 'idx_lokasi_freezer'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP INDEX `idx_lokasi_freezer`',
  'SELECT "indeks idx_lokasi_freezer tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND INDEX_NAME = 'uq_lokasi_kode'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP INDEX `uq_lokasi_kode`',
  'SELECT "unique key uq_lokasi_kode tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. Hapus kolom tambahan satu per satu
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'dibuat_pada'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP COLUMN `dibuat_pada`',
  'SELECT "kolom lokasi.dibuat_pada tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'keterangan'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP COLUMN `keterangan`',
  'SELECT "kolom lokasi.keterangan tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'kode_rak'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP COLUMN `kode_rak`',
  'SELECT "kolom lokasi.kode_rak tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'nama_freezer'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP COLUMN `nama_freezer`',
  'SELECT "kolom lokasi.nama_freezer tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'kode_lokasi'
);
SET @sql := IF(@ada > 0,
  'ALTER TABLE `lokasi` DROP COLUMN `kode_lokasi`',
  'SELECT "kolom lokasi.kode_lokasi tidak ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Rollback 002 selesai.' AS hasil;

-- ------------------------------------------------------------
-- Cek hasil (opsional):
--   SHOW COLUMNS FROM lokasi;
--   SELECT COUNT(*) AS produk FROM produk;
--   SELECT COUNT(*) AS transaksi FROM transaksi;
--   SELECT COUNT(*) AS lokasi FROM lokasi;
-- ------------------------------------------------------------
