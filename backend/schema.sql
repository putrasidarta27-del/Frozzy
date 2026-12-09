-- ============================================================
-- Frozzy - schema.sql (struktur database saja, tanpa data uji)
-- Database : db_frozzy (MariaDB 10.4 / MySQL, phpMyAdmin)
-- Dibuat dari dump terbaru (termasuk tabel password_reset_otps).
--
-- Cara pakai: buat database db_frozzy, pilih, lalu import file ini.
-- Aman dijalankan ulang: memakai CREATE TABLE IF NOT EXISTS,
-- tidak ada DROP TABLE dan tidak ada data yang ditimpa.
-- Setiap ada tabel/kolom baru, tambahkan ke file ini lalu commit.
-- ============================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';
CREATE DATABASE IF NOT EXISTS `db_frozzy` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE `db_frozzy`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nama` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` varchar(15) NOT NULL DEFAULT 'Pegawai',
  `dibuat_pada` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kategori` (
  `id_kategori` int(11) NOT NULL AUTO_INCREMENT,
  `nama_kategori` varchar(25) NOT NULL,
  PRIMARY KEY (`id_kategori`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk] (migration 002)
--   kode_lokasi  : kode rak yang dibaca pegawai, contoh FZ-A02-R01 (UNIQUE)
--   nama_freezer : identitas freezer untuk filter, contoh A02
--   kode_rak     : identitas rak, contoh R01
--   keterangan   : catatan bebas
--   dibuat_pada  : jejak waktu pembuatan baris lokasi
-- Rollback: backend/migrations/002_lokasi_produk_rollback.sql
CREATE TABLE IF NOT EXISTS `lokasi` (
  `id_lokasi` int(11) NOT NULL AUTO_INCREMENT,
  `nama_lokasi` varchar(25) NOT NULL,
  `kode_lokasi` varchar(20) DEFAULT NULL,
  `nama_freezer` varchar(20) DEFAULT NULL,
  `kode_rak` varchar(20) DEFAULT NULL,
  `keterangan` varchar(255) DEFAULT NULL,
  `dibuat_pada` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_lokasi`),
  UNIQUE KEY `uq_lokasi_kode` (`kode_lokasi`),
  KEY `idx_lokasi_freezer` (`nama_freezer`),
  CONSTRAINT `chk_lokasi_kode_format` CHECK (`kode_lokasi` IS NULL OR `kode_lokasi` REGEXP '^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `produk` (
  `id_produk` int(11) NOT NULL AUTO_INCREMENT,
  `id_lokasi` int(11) NOT NULL,
  `id_kategori` int(11) NOT NULL,
  `barcode` varchar(20) NOT NULL,
  `nama_produk` varchar(100) NOT NULL,
  `harga_jual` int(11) NOT NULL,
  `stok_terakhir` int(11) NOT NULL DEFAULT 0,
  `stok_minimum` int(11) NOT NULL DEFAULT 10,
  `deskripsi` text DEFAULT NULL,
  `image_url` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_produk`),
  UNIQUE KEY `barcode` (`barcode`),
  KEY `id_lokasi` (`id_lokasi`),
  KEY `id_kategori` (`id_kategori`),
  CONSTRAINT `produk_ibfk_1` FOREIGN KEY (`id_lokasi`) REFERENCES `lokasi` (`id_lokasi`),
  CONSTRAINT `produk_ibfk_2` FOREIGN KEY (`id_kategori`) REFERENCES `kategori` (`id_kategori`),
  CONSTRAINT `chk_produk_stok_positif` CHECK (`stok_terakhir` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `transaksi` (
  `id_transaksi` int(11) NOT NULL AUTO_INCREMENT,
  `id_user` int(11) NOT NULL,
  `nama_pembeli` varchar(100) DEFAULT NULL,
  `tgl_transaksi` datetime NOT NULL DEFAULT current_timestamp(),
  `total_transaksi` int(11) NOT NULL,
  `kanal_penjualan` tinyint(1) NOT NULL,
  `kanal` varchar(10) NOT NULL DEFAULT 'Toko',
  `metode_transaksi` varchar(15) NOT NULL,
  `order_id_midtrans` varchar(100) DEFAULT NULL,
  `status_pembayaran` varchar(20) NOT NULL DEFAULT 'Lunas',
  `midtrans_payment_type` varchar(30) DEFAULT NULL,
  `midtrans_bank` varchar(30) DEFAULT NULL,
  `midtrans_va_number` varchar(100) DEFAULT NULL,
  `midtrans_qr_string` text DEFAULT NULL,
  `midtrans_expiry_time` datetime DEFAULT NULL,
  PRIMARY KEY (`id_transaksi`),
  UNIQUE KEY `uq_transaksi_order_midtrans` (`order_id_midtrans`),
  KEY `id_user` (`id_user`),
  KEY `idx_transaksi_tgl` (`tgl_transaksi`,`status_pembayaran`),
  CONSTRAINT `transaksi_ibfk_1` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`),
  CONSTRAINT `chk_transaksi_total_positif` CHECK (`total_transaksi` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `detail_transaksi` (
  `id_detail` int(11) NOT NULL AUTO_INCREMENT,
  `id_transaksi` int(11) NOT NULL,
  `id_produk` int(11) NOT NULL,
  `jumlah_transaksi` int(11) NOT NULL,
  `harga_satuan` int(11) NOT NULL,
  `subtotal` int(11) NOT NULL,
  PRIMARY KEY (`id_detail`),
  KEY `id_transaksi` (`id_transaksi`),
  KEY `id_produk` (`id_produk`),
  CONSTRAINT `detail_transaksi_ibfk_1` FOREIGN KEY (`id_transaksi`) REFERENCES `transaksi` (`id_transaksi`) ON DELETE CASCADE,
  CONSTRAINT `detail_transaksi_ibfk_2` FOREIGN KEY (`id_produk`) REFERENCES `produk` (`id_produk`),
  CONSTRAINT `chk_detail_jumlah_positif` CHECK (`jumlah_transaksi` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifikasi` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `id_user` int(11) NOT NULL,
  `jenis` varchar(30) NOT NULL,
  `judul` varchar(100) NOT NULL,
  `isi` varchar(255) NOT NULL,
  `data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`data`)),
  `dibaca` tinyint(1) NOT NULL DEFAULT 0,
  `dibuat_pada` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_notifikasi_user` (`id_user`,`dibaca`),
  CONSTRAINT `fk_notifikasi_user` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `push_tokens` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `expo_push_token` varchar(255) NOT NULL,
  `dibuat_pada` datetime NOT NULL DEFAULT current_timestamp(),
  `diperbarui_pada` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `expo_push_token` (`expo_push_token`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `push_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `riwayat_stok` (
  `id_riwayat` int(11) NOT NULL AUTO_INCREMENT,
  `id_produk` int(11) NOT NULL,
  `jumlah_stok` int(11) NOT NULL DEFAULT 0,
  `arah` varchar(10) NOT NULL DEFAULT 'keluar',
  `tgl_update` datetime NOT NULL DEFAULT current_timestamp(),
  `keterangan_stok` varchar(50) NOT NULL,
  PRIMARY KEY (`id_riwayat`),
  KEY `id_produk` (`id_produk`),
  CONSTRAINT `riwayat_stok_ibfk_1` FOREIGN KEY (`id_produk`) REFERENCES `produk` (`id_produk`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS `password_reset_otps` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `email` varchar(255) NOT NULL,
  `otp_hash` varchar(255) NOT NULL,
  `expires_at` datetime NOT NULL,
  `attempts` int(11) NOT NULL DEFAULT 0,
  `used_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_reset_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;