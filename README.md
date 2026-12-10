# Frozzy — Sistem Manajemen Inventaris & Penjualan Frozen Food

Aplikasi mobile (React Native + Expo) dengan backend Node.js/Express dan database MySQL `db_frozzy`.

> Catatan: `README.md` ini menggantikan panduan lama. Skema database yang **aktif** hanyalah
> `backend/schema.sql` (+ migration di `backend/migrations/`). File SQL lama telah
> dipindahkan ke `Aset/Database/arsip/` dan **bukan** panduan instalasi.

---

## 1. Prasyarat

- Node.js 18+
- MySQL / MariaDB (XAMPP disarankan). Nama database: **`db_frozzy`** (bukan `frozzy_db`).
- Untuk fitur pembayaran: akun Midtrans **Sandbox**.

---

## 2. Setup Database

Semua perintah dijalankan dari folder `backend/`.

### 2a. Buat database & struktur (instalasi baru)

```bash
mysql -u root -e "CREATE DATABASE IF NOT EXISTS db_frozzy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql -u root db_frozzy < schema.sql
```

`backend/schema.sql` bersifat idempotent (`CREATE TABLE IF NOT EXISTS`) dan tidak menghapus data.
Catatan: `schema.sql` sudah memuat `CREATE DATABASE IF NOT EXISTS db_frozzy` + `USE db_frozzy`
di dalamnya, sehingga argumen nama database pada perintah import boleh dihilangkan.

### 2b. Database yang sudah berjalan (upgrade)

Terapkan migration secara berurutan. **Selalu backup dulu:**

```bash
mysqldump -u root db_frozzy > ../backup/db_frozzy_sebelum_migration.sql
mysql -u root db_frozzy < migrations/001_penyesuaian_srs.sql
```

Rollback tersedia di `migrations/001_rollback.sql` (lihat peringatan di dalamnya).

Migration `001` menambahkan:
- `produk.stok_minimum` (batas stok menipis per produk)
- `riwayat_stok.jumlah_stok` → `INT` dan kolom `arah` (`masuk`/`keluar`)
- tabel `barang_masuk` (restock)
- `transaksi.kanal` (`Toko`/`Online`) + indeks laporan
- CHECK constraint: stok ≥ 0, jumlah detail > 0, total ≥ 0

### 2c. Data awal kategori & lokasi (opsional)

```sql
USE db_frozzy;
INSERT INTO kategori (nama_kategori) VALUES ('Frozen Food'), ('Seafood'), ('Daging'), ('Dimsum & Pau'), ('Sayuran & Olahan');
INSERT INTO lokasi (nama_lokasi) VALUES ('Freezer Zone A-02'), ('Chiller B-03 (Depan)');
```

---

## 3. Konfigurasi Backend

Salin `backend/.env.example` ke `backend/.env` lalu isi:

```
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=db_frozzy
JWT_SECRET=ganti-dengan-rahasia-panjang
MIDTRANS_SERVER_KEY=SB-Mid-server-xxxxxxxx   # key SANDBOX
MIDTRANS_CLIENT_KEY=SB-Mid-client-xxxxxxxx   # opsional (Core API tidak memakainya)
MIDTRANS_IS_PRODUCTION=false
```

Aturan keamanan:
- `MIDTRANS_SERVER_KEY` **hanya** di backend. Jangan pernah dikirim/di-log.
- Mode Sandbox: key berawalan `SB-Mid-server-` dan `MIDTRANS_IS_PRODUCTION=false`.
- `.env` tidak boleh di-commit.

Install & jalankan:

```bash
cd backend
npm install
npm run dev        # atau: npm start
```

Server berjalan di `http://localhost:3000`. Log startup hanya menampilkan mode & panjang key, bukan nilainya.

---

## 4. Akun & Role

- **Registrasi publik hanya membuat akun `Pegawai`.** Field `role` pada body register diabaikan.
- **Akun `Pemilik`** dibuat lewat mekanisme administrasi aman:

```bash
cd backend
node scripts/buat-pemilik.js owner@frozzy.id "PasswordKuat123!" "Nama Pemilik"
```

Atau promosikan Pegawai lewat endpoint `PUT /auth/pengguna/:id/role` (hanya bisa dipanggil oleh Pemilik).

Registrasi Pegawai via API (role otomatis Pegawai):

```
POST http://localhost:3000/auth/register
Content-Type: application/json

{ "nama": "Kasir Satu", "email": "kasir@frozzy.id", "password": "password123" }
```

Login:

```
POST http://localhost:3000/auth/login
{ "email": "owner@frozzy.id", "password": "PasswordKuat123!" }
```

---

## 5. Menjalankan Frontend

```bash
cd frontend
npm install
npx expo start
```

Tambahkan ke `frontend/.env`:

```
EXPO_PUBLIC_API_URL=http://<IP-LAN-KOMPUTER>:3000
```

Gunakan IP LAN (bukan `localhost`) bila menjalankan di HP/emulator agar bisa menghubungi backend.

---

## 6. Ringkasan Hak Akses

| Aksi | Pegawai | Pemilik |
|---|---|---|
| Login | ✅ | ✅ |
| Lihat produk & katalog | ✅ | ✅ |
| Tambah/ubah/hapus produk | ❌ (403) | ✅ |
| Buat transaksi (tunai/QRIS/transfer) | ✅ | ✅ |
| Lihat riwayat transaksi pelanggan | semua transaksi | semua transaksi |
| Restock / barang masuk | ❌ (403) | ✅ |
| Laporan penjualan | ❌ (403) | ✅ |
| Kelola role pengguna | ❌ (403) | ✅ |

---

## 7. Pengujian Backend

Skrip uji (butuh backend berjalan):

```bash
cd backend
node scripts/uji-p0.js      # role, hak akses produk, integritas stok & konkurensi
node scripts/uji-p1.js      # restock & laporan penjualan
node scripts/uji-ui-kontrak.js # kontrak JSON yang dipakai layar frontend (restock/laporan)
node scripts/uji-endpoint.js# alur Midtrans QRIS/VA + tunai
node scripts/uji-webhook.js <ORDER_ID> settlement accept   # webhook & idempotensi
```

---

## 8. Catatan Tambahan

- QRIS memakai Midtrans Core API `payment_type: qris`; Transfer memakai `bank_transfer` (VA). Keduanya **bukan** Snap.
- Transaksi digital berstatus `Pending` sampai webhook/status endpoint mengonfirmasi `Lunas`. Stok hanya berkurang sekali saat `Lunas`.
- Transaksi non-Lunas (Pending/Batal/Expired/Gagal) tidak dihitung di laporan.
