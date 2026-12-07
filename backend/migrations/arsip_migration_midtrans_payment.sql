USE db_frozzy;
ALTER TABLE transaksi
  ADD COLUMN midtrans_payment_type varchar(30) DEFAULT NULL,
  ADD COLUMN midtrans_bank varchar(30) DEFAULT NULL,
  ADD COLUMN midtrans_va_number varchar(100) DEFAULT NULL,
  ADD COLUMN midtrans_qr_string text DEFAULT NULL,
  ADD COLUMN midtrans_expiry_time datetime DEFAULT NULL;
