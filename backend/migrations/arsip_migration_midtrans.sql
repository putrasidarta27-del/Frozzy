USE db_frozzy;
ALTER TABLE transaksi ADD COLUMN order_id_midtrans varchar(100) DEFAULT NULL, ADD COLUMN status_pembayaran varchar(20) NOT NULL DEFAULT 'Lunas';
ALTER TABLE transaksi ADD UNIQUE KEY uq_transaksi_order_midtrans (order_id_midtrans);
