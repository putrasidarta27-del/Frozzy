-- ============================================================
-- Frozzy - Migration 004 : Pemetaan Lokasi Produk Berdasarkan Kategori
-- Tujuan : memastikan setiap produk memiliki kode lokasi penyimpanan
--          yang konsisten dengan kategorinya, tanpa menghapus data lama.
--
-- Pemetaan resmi (sesuai backend/routes/produk.js & frontend/utils/lokasi.js):
--   Frozen Food      -> FZ-A01-R01 (Freezer A01, Rak R01)
--   Seafood          -> FZ-A02-R01 (Freezer A02, Rak R01)
--   Daging           -> FZ-B01-R01 (Freezer B01, Rak R01)
--   Dimsum & Pau     -> FZ-B02-R01 (Freezer B02, Rak R01)
--   Sayuran & Olahan -> FZ-B03-R01 (Freezer B03, Rak R01)
--
-- Sifat  : Aman dijalankan ulang (idempotent), tidak ada DROP/DELETE.
-- ============================================================

USE `db_frozzy`;

-- 1. Pastikan seluruh baris lokasi baku tersedia
INSERT INTO `lokasi` (`nama_lokasi`, `kode_lokasi`, `nama_freezer`, `kode_rak`, `keterangan`)
VALUES
  ('FZ-A01-R01', 'FZ-A01-R01', 'A01', 'R01', 'Lokasi kategori Frozen Food'),
  ('FZ-A02-R01', 'FZ-A02-R01', 'A02', 'R01', 'Lokasi kategori Seafood'),
  ('FZ-B01-R01', 'FZ-B01-R01', 'B01', 'R01', 'Lokasi kategori Daging'),
  ('FZ-B02-R01', 'FZ-B02-R01', 'B02', 'R01', 'Lokasi kategori Dimsum & Pau'),
  ('FZ-B03-R01', 'FZ-B03-R01', 'B03', 'R01', 'Lokasi kategori Sayuran & Olahan')
ON DUPLICATE KEY UPDATE
  `nama_freezer` = VALUES(`nama_freezer`),
  `kode_rak` = VALUES(`kode_rak`);

-- 2. Perbarui id_lokasi seluruh produk yang sudah terdaftar sesuai kategorinya
UPDATE `produk` p
JOIN `kategori` k ON k.`id_kategori` = p.`id_kategori`
JOIN `lokasi` l ON l.`kode_lokasi` = CASE k.`nama_kategori`
  WHEN 'Frozen Food' THEN 'FZ-A01-R01'
  WHEN 'Seafood' THEN 'FZ-A02-R01'
  WHEN 'Daging' THEN 'FZ-B01-R01'
  WHEN 'Dimsum & Pau' THEN 'FZ-B02-R01'
  WHEN 'Sayuran & Olahan' THEN 'FZ-B03-R01'
  ELSE NULL
END
SET p.`id_lokasi` = l.`id_lokasi`;

SELECT 'Migration 004 selesai: lokasi produk disesuaikan dengan kategori.' AS hasil;
