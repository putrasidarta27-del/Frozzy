-- ============================================================
-- Frozzy - Migration 002 : Kode Lokasi Penyimpanan Produk
-- Tujuan : setiap produk punya kode lokasi rak yang jelas (FZ-A01-R01)
--          supaya pegawai tahu posisi barang di freezer.
--
-- Sifat  : AMAN DIJALANKAN BERULANG (idempotent) dan TIDAK destruktif.
--          - Tidak ada DROP TABLE / DROP COLUMN.
--          - Tidak menghapus atau mereset data produk, transaksi, stok.
--          - Produk lama (yang belum punya kode rak) tetap tampil & bisa diedit.
--
-- Desain:
--   Tabel `lokasi` sudah ada sejak awal dan sudah dipakai produk (id_lokasi NOT NULL),
--   jadi TIDAK dibuat tabel baru. Tabel itu dilengkapi kolom terstruktur:
--     kode_lokasi   -> 'FZ-A01-R01' (UNIQUE; inilah kode yang dibaca pegawai)
--     nama_freezer  -> 'A01'  (identitas freezer, untuk filter per freezer)
--     kode_rak      -> 'R01'  (identitas rak/posisi)
--     keterangan    -> catatan bebas
--   Satu produk = satu lokasi utama (produk.id_lokasi), sesuai struktur bisnis
--   yang sudah ada. Tidak ada relasi many-to-many yang tidak diperlukan.
--
-- Prasyarat: BACKUP dulu!
--   Sudah tersedia: backup/db_frozzy_backup_sebelum_lokasi_<timestamp>.sql
--
-- Cara pakai (phpMyAdmin: tab SQL, atau CLI):
--   mysql -u root db_frozzy < backend/migrations/002_lokasi_produk.sql
--
-- Rollback: backend/migrations/002_lokasi_produk_rollback.sql
-- ============================================================

USE `db_frozzy`;

-- ------------------------------------------------------------
-- 1. Kolom baru pada tabel `lokasi` (dicek satu per satu)
-- ------------------------------------------------------------

-- 1a. kode_lokasi
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'kode_lokasi'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD COLUMN `kode_lokasi` varchar(20) DEFAULT NULL AFTER `nama_lokasi`',
  'SELECT "kolom lokasi.kode_lokasi sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 1b. nama_freezer
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'nama_freezer'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD COLUMN `nama_freezer` varchar(20) DEFAULT NULL AFTER `kode_lokasi`',
  'SELECT "kolom lokasi.nama_freezer sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 1c. kode_rak
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'kode_rak'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD COLUMN `kode_rak` varchar(20) DEFAULT NULL AFTER `nama_freezer`',
  'SELECT "kolom lokasi.kode_rak sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 1d. keterangan
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'keterangan'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD COLUMN `keterangan` varchar(255) DEFAULT NULL AFTER `kode_rak`',
  'SELECT "kolom lokasi.keterangan sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 1e. dibuat_pada (jejak waktu, tidak wajib untuk fitur)
SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND COLUMN_NAME = 'dibuat_pada'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD COLUMN `dibuat_pada` datetime NOT NULL DEFAULT current_timestamp()',
  'SELECT "kolom lokasi.dibuat_pada sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2. Isi kode lokasi untuk baris lokasi yang SUDAH ADA.
--    Aturan: "Freezer Zone A-02" -> FZ-A02-R01 (freezer A02, rak R01),
--            "Chiller B-03 (Depan)" -> FZ-B03-R01.
--    Baris yang tidak mengandung pola huruf+angka tetap dibiarkan NULL
--    (artinya produknya tampil sebagai "lokasi belum diatur"), lalu Pemilik
--    dapat melengkapinya dari aplikasi.
--    Baris lama tidak dihapus dan nama_lokasi tidak diubah.
--
--    CATATAN PENTING: untuk nama yang TIDAK punya pola huruf+angka,
--    REGEXP_SUBSTR mengembalikan string KOSONG (bukan NULL). Karena itu
--    syaratnya memakai `<> ''` juga, kalau tidak kode kosong ikut
--    diproses menjadi kode tidak valid (mis. "FZ--R01") yang melanggar
--    CHECK constraint di langkah 5.
-- ------------------------------------------------------------
UPDATE `lokasi`
SET
  `nama_freezer` = UPPER(REGEXP_REPLACE(REGEXP_SUBSTR(`nama_lokasi`, '[A-Za-z]+[ -]?[0-9]+'), '[^A-Za-z0-9]', '')),
  `kode_rak`     = 'R01',
  `kode_lokasi`  = CONCAT(
                     'FZ-',
                     UPPER(REGEXP_REPLACE(REGEXP_SUBSTR(`nama_lokasi`, '[A-Za-z]+[ -]?[0-9]+'), '[^A-Za-z0-9]', '')),
                     '-R01'
                   )
WHERE (`kode_lokasi` IS NULL OR `kode_lokasi` = '' OR `kode_lokasi` NOT REGEXP '^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$')
  AND REGEXP_SUBSTR(`nama_lokasi`, '[A-Za-z]+[ -]?[0-9]+') IS NOT NULL
  AND REGEXP_SUBSTR(`nama_lokasi`, '[A-Za-z]+[ -]?[0-9]+') <> '';

-- ------------------------------------------------------------
-- 3. Kode lokasi harus unik (dua produk tidak boleh tertukar posisinya).
--    UNIQUE index membolehkan banyak NULL, jadi lokasi yang belum
--    berkode tetap aman.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND INDEX_NAME = 'uq_lokasi_kode'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD UNIQUE KEY `uq_lokasi_kode` (`kode_lokasi`)',
  'SELECT "unique key uq_lokasi_kode sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 4. Indeks untuk pencarian/filter berdasarkan lokasi
--    (pencarian kode lokasi & filter per freezer dilakukan lewat join produk-lokasi)
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi' AND INDEX_NAME = 'idx_lokasi_freezer'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD INDEX `idx_lokasi_freezer` (`nama_freezer`)',
  'SELECT "indeks idx_lokasi_freezer sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 5. Validasi format kode lokasi di level database.
--    Format resmi: FZ-<FREEZER>-<RAK>  contoh FZ-A01-R01, FZ-B02-R03.
--    Memakai CHECK (MariaDB 10.2+ / MySQL 8.0.16+).
--    Lokasi lama yang belum berkode (NULL) tetap diizinkan.
-- ------------------------------------------------------------
SET @ada := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lokasi'
    AND CONSTRAINT_NAME = 'chk_lokasi_kode_format'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `lokasi` ADD CONSTRAINT `chk_lokasi_kode_format` CHECK (`kode_lokasi` IS NULL OR `kode_lokasi` REGEXP ''^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$'')',
  'SELECT "constraint chk_lokasi_kode_format sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Migration 002 selesai.' AS hasil;

-- ------------------------------------------------------------
-- Cek hasil (opsional):
--   SELECT id_lokasi, nama_lokasi, kode_lokasi, nama_freezer, kode_rak FROM lokasi;
--   SELECT COUNT(*) AS produk_tanpa_lokasi_berkode
--     FROM produk p JOIN lokasi l ON l.id_lokasi = p.id_lokasi
--    WHERE l.kode_lokasi IS NULL;
-- ------------------------------------------------------------
