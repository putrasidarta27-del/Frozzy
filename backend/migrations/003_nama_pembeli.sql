-- ============================================================
-- Frozzy - Migration 003
-- Tujuan : menambah kolom opsional `nama_pembeli` pada tabel `transaksi`
--          untuk keperluan struk dan pesan WhatsApp otomatis.
-- Sifat   : AMAN DIJALANKAN BERULANG (idempotent) dan TIDAK destruktif.
--
-- Cara pakai (phpMyAdmin: tab SQL, atau CLI):
--   mysql -u root db_frozzy < backend/migrations/003_nama_pembeli.sql
--
-- Rollback: lihat backend/migrations/003_nama_pembeli_rollback.sql
-- ============================================================

USE `db_frozzy`;

SET @ada := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaksi' AND COLUMN_NAME = 'nama_pembeli'
);
SET @sql := IF(@ada = 0,
  'ALTER TABLE `transaksi` ADD COLUMN `nama_pembeli` varchar(100) DEFAULT NULL AFTER `id_user`',
  'SELECT "kolom transaksi.nama_pembeli sudah ada" AS info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Migration 003 selesai.' AS hasil;
