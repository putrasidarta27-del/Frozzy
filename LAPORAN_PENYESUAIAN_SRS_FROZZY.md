# Laporan Penyesuaian SRS — Frozzy

**Nama proyek:** Frozzy — Sistem Manajemen Inventaris & Penjualan Frozen Food
**Teknologi:** React Native (Expo SDK ~58) + Node.js (Express) + MySQL/MariaDB (`db_frozzy`)
**Versi dokumen:** 1.0 (final)
**Tanggal:** 2026
**Disusun oleh:** Tim pengembang Frozzy
**Acuan:** `Analisis_Kebutuhan_PjBL_Tahap 2.md`

> Catatan kejujuran status: setiap status pada dokumen ini hanya diberikan
> berdasarkan bukti uji **request HTTP nyata** ke server yang berjalan
> (`scripts/uji-p0.js`, `uji-p1.js`, `uji-ui-kontrak.js`, `uji-endpoint.js`,
> `uji-webhook.js`) dan pembangunan bundle Android (`npx expo export`).
> Fitur yang hanya lolos pemeriksaan sintaks/lint **tidak** diberi label
> "SELESAI DAN TERUJI". Pengujian pada perangkat Android fisik (tap UI,
> pemindaian kamera) tidak dapat dijalankan pada lingkungan ini sehingga
> fitur yang hanya bisa dipastikan lewat interaksi layar ditandai
> "SELESAI TETAPI BELUM TERUJI".

---

## 1. Ringkasan Perubahan

Pekerjaan ini **menyesuaikan** aplikasi Frozzy yang sudah ada (bukan membuat ulang)
agar sesuai dengan SRS Tahap 2, tanpa mengganti teknologi utama dan tanpa menghapus
fitur yang sudah berjalan. Ringkasan perubahan utama:

1. **Keamanan role ditegakkan di backend.** Registrasi publik kini **selalu**
   menghasilkan akun `Pegawai` (field `role` pada body diabaikan). Promosi role hanya
   lewat endpoint khusus Pemilik. Operasi tulis produk (`POST/PUT/DELETE /produk`),
   restock, laporan, dan manajemen pengguna dijaga middleware `khususPemilik`
   (bukan sekadar menyembunyikan tombol).
2. **Integritas stok & transaksi.** Validasi jumlah item > 0, harga/subtotal dihitung
   di backend, pengurangan stok memakai `SELECT ... FOR UPDATE` (row locking) di dalam
   transaksi DB dengan rollback, dan penambahan stok idempoten (tidak dobel saat webhook
   duplikat). Ditambah CHECK constraint: stok ≥ 0, jumlah detail > 0, total ≥ 0.
3. **Metode pembayaran.** UI hanya menampilkan **Tunai, QRIS, Transfer Bank**;
   "Midtrans" tidak muncul sebagai metode. QRIS/VA memakai Midtrans **Core API** di
   balik layar. Status **Lunas tidak pernah ditandai karena QR/VA berhasil dibuat** —
   hanya lewat webhook/status server yang terverifikasi.
4. **Laporan penjualan** harian & mingguan memakai **agregasi SQL nyata** di backend;
   transaksi Pending/Batal/Expired/Gagal **tidak** dihitung.
5. **Fitur pendukung SRS** yang ditambahkan: restock/barang masuk (`barang_masuk`),
   indikator stok menipis per-produk (`stok_minimum`), filter lokasi freezer,
   riwayat transaksi dengan filter lanjutan, dan struk PDF + berbagi (share sheet).
6. **Perapian dokumen & skema.** `backend/schema.sql` dijadikan acuan tunggal struktur,
   file SQL lama diarsipkan, README ditulis ulang, migration + rollback disediakan.

---

## 2. Temuan Audit yang Diperbaiki

| Kode | Temuan | Status | Keterangan |
|------|--------|--------|------------|
| FND-001 | Registrasi publik menerima `role` dari klien (bisa membuat Pemilik) | Diperbaiki & teruji | `POST /auth/register` mengabaikan `role`; selalu `Pegawai`. Uji `uji-p0.js`: register dengan `role:'Pemilik'` → tersimpan `Pegawai`. |
| FND-002 | Belum ada pemisahan kanal penjualan Toko/Online | Diperbaiki & teruji | Kolom `transaksi.kanal`; `POST /transaksi` menerima `kanal` (default `Toko`). Uji: `kanal=Online` tersimpan, tanpa `kanal` → `Toko`. |
| FND-003 | Laporan penjualan belum ada / berpotensi menghitung transaksi gagal | Diperbaiki & teruji | `routes/laporan.js` agregasi SQL, hanya `status_pembayaran='Lunas'`. Uji: omzet API = omzet SQL. |
| FND-004 | Belum ada struk untuk dibagikan/dicetak | Diperbaiki, belum teruji di perangkat | `utils/struk.js` (expo-print + expo-sharing); bundle Android sukses; belum diuji tap di HP. **Lanjutan (§14):** share sheet unified Android+iOS, `UTI`+`mimeType`, alur "Unduh Struk PDF" diubah jadi "Bagikan Struk" (share sheet) + "Cetak/Simpan PDF"; logika struk diuji `uji-struk.js` (29 lulus). |
| FND-005 | Belum ada pencatatan restock (barang masuk) | Diperbaiki & teruji | `routes/barangMasuk.js` + `barang_masuk`; stok bertambah, tercatat di riwayat_stok (`arah='masuk'`). |
| FND-006 | Tombol titik-tiga produk tidak berfungsi (hanya `alert`) | Diperbaiki, belum teruji di perangkat | Menu aksi nyata: Lihat Detail / Edit / Hapus (gating role). Bundle sukses. |
| FND-007 | Tidak ada mekanisme aman membuat akun Pemilik | Diperbaiki & teruji | `scripts/buat-pemilik.js` + `PUT /auth/pengguna/:id/role` (khusus Pemilik). |
| FND-008 | Operasi tulis produk tidak dijaga role di backend | Diperbaiki & teruji | `khususPemilik` pada POST/PUT/DELETE produk. Uji: Pegawai → 403. |
| FND-009 | Stok bisa negatif / jumlah item tak divalidasi | Diperbaiki & teruji | Validasi backend + CHECK constraint + row lock. Uji konkurensi: 1×201 & 1×409, stok tidak negatif. |
| FND-010 | Harga/subtotal bisa dikirim dari klien | Diperbaiki & teruji | Backend menghitung dari `produk.harga_jual`; input klien diabaikan. |
| FND-011 | Pengurangan stok bisa dobel saat webhook duplikat | Diperbaiki & teruji | Idempoten: webhook duplikat tidak menurunkan stok lagi (uji-webhook). |
| FND-012 | Batas stok menipis di-hardcode (10) di frontend | Diperbaiki, belum teruji di perangkat | Pakai `produk.stok_minimum` dari server (default 10). |
| FND-013 | Tidak ada filter lokasi freezer (US-10) | Diperbaiki, belum teruji di perangkat | Filter lokasi di `produk.js` dari data DB; lokasi ditampilkan di kartu & detail. **Lanjutan (§14):** difilter berdasarkan **kode rak** `FZ-A02-R01`, filter per freezer, form tambah/edit produk wajib isi lokasi, lokasi tampil di katalog/detail/kasir/struk. |
| FND-014 | "Midtrans" berpotensi tampil sebagai metode pembayaran | Diperbaiki & teruji | UI hanya Tunai/QRIS/Transfer; Core API di balik layar. |
| FND-015 | Status Lunas bisa salah ditandai saat QR/VA dibuat | Diperbaiki & teruji | QRIS/VA tetap `Pending` sampai webhook; stok tidak berubah saat Pending. |
| FND-016 | `riwayat_stok.jumlah_stok` bertipe `varchar` & tanpa arah | Diperbaiki & teruji | Migration: `int` + kolom `arah`. Arah data lama dikoreksi (85 baris). |
| FND-017 | Skema acuan ganda (schema.sql vs dump lama) & README keliru | Diperbaiki | `schema.sql` jadi acuan; dump lama diarsipkan; README ditulis ulang. |
| FND-018 | Tidak ada migration & rollback aman | Diperbaiki & teruji | `001_penyesuaian_srs.sql` + `001_rollback.sql` (diuji pada salinan DB, data tetap utuh). |
| FND-019 | Backfill migration 002 menghasilkan kode lokasi tidak valid untuk nama tanpa pola huruf+angka (mis. `"Tanpa Angka"` → `FZ--R01`), sehingga melanggar CHECK constraint | Diperbaiki & teruji | `002_lokasi_produk.sql` memakai syarat tambahan `REGEXP_SUBSTR(...) <> ''`. Diuji di `uji-migration-002.js` (28 lulus, termasuk skenario nama tanpa pola). |

---

## 3. Temuan Belum Diperbaiki

| Kode | Temuan | Alasan / Rencana |
|------|--------|------------------|
| BLM-01 | `MIDTRANS_CLIENT_KEY` di `.env` masih ber-prefix Production (`Mid-client-...`) sementara Server Key sudah Sandbox | Core API (QRIS/VA) hanya memakai Server Key sehingga runtime aman, tetapi key harus diselaraskan ke Sandbox. **Perlu rotasi/cleanup `.env` oleh admin** (bukan diubah otomatis agar tidak merusak kredensial). |
| BLM-02 | `MIDTRANS_SIGNATURE_KEY` berisi Server Key Production | Sama seperti BLM-01; perlu rotasi. |
| BLM-03 | Uji webhook **asli dari dashboard Midtrans** (bukan simulasi payload) belum dilakukan | Butuh URL publik (tunnel/ngrok). Simulasi payload dengan signature valid sudah diuji. |
| BLM-04 | Uji UI di perangkat Android fisik (tap, kamera barcode) belum dilakukan | Butuh perangkat + environment Metro. Bundle Android sudah berhasil diekspor. |
| BLM-05 | Error ESLint lama `react-hooks/set-state-in-effect` pada `tambah-produk.js`, `edit-produk.js`, `penjualan.js`, dan BOM pada `sign-in` | Bukan bagian pekerjaan ini; tidak mengubah perilaku. Dibiarkan agar diff tetap fokus. |
| BLM-06 | Integrasi marketplace Shopee (US-02) & Gojek/Grab (US-12) | Di luar ruang lingkup SRS (Won't). |
| BLM-07 | Pengiriman struk ke **email** via API khusus (bukan share sheet) | Saat ini memakai share sheet native (bisa pilih aplikasi email). Integrasi SMTP khusus struk belum dibuat. |

---

## 4. File Frontend Dibuat/Dibuat Ulang/Diubah

**Dibuat:**
- `frontend/app/(app)/barang-masuk.js` — halaman restock (form + riwayat), khusus Pemilik.
- `frontend/app/(app)/laporan.js` — laporan harian & mingguan (kartu omzet, grafik per hari, produk terlaris, daftar transaksi).
- `frontend/services/barangMasukService.js` — klien API barang masuk.
- `frontend/services/laporanService.js` — klien API laporan.
- `frontend/utils/struk.js` — HTML struk + cetak/bagikan PDF (expo-print + expo-sharing).
- `frontend/.eslintrc.js` — konfigurasi lint.

**Diubah:**
- `frontend/context/ProductContext.js` — tambah `hargaAngka`, `stokAngka`, `stokMin`, `lokasi`; kirim `stok_minimum`/`lokasi` ke server.
- `frontend/context/TransaksiContext.js` — dukung `kanal` pada `buatTransaksi`.
- `frontend/services/transaksiService.js` — kirim `kanal`.
- `frontend/app/(app)/produk.js` — filter kategori & **lokasi freezer** dinamis dari DB, tombol tambah gated role, menu titik-tiga berfungsi, indikator stok menipis per-produk.
- `frontend/app/(app)/detail-produk.js` — tampilkan lokasi freezer, gating tombol edit/hapus (Pemilik), hapus lewat layar sukses, hapus tombol titik-tiga palsu.
- `frontend/app/(app)/hapus-produk-sukses.js` — benar-benar memanggil `deleteProduct` ke server (status memproses/sukses/gagal).
- `frontend/app/(app)/pembayaran.js` — pemilih **kanal** Toko/Online, kirim ke `buatTransaksi`.
- `frontend/app/(app)/transaksi.js` — filter lanjutan (status/kanal/metode) + reset.
- `frontend/app/(app)/detail-transaksi.js` — tombol bagikan & cetak struk.
- `frontend/app/(app)/beranda.js` — menu cepat Pemilik: Barang Masuk & Laporan.
- `frontend/package.json` / `package-lock.json` — dependensi terkait.

---

## 5. File Backend Dibuat/Dibuat Ulang/Diubah

**Dibuat:**
- `backend/routes/barangMasuk.js` — restock (POST/GET/GET produk), transaksi DB + row lock.
- `backend/routes/laporan.js` — laporan harian/mingguan/rentang (agregasi SQL).
- `backend/migrations/001_penyesuaian_srs.sql` — migration struktur.
- `backend/migrations/001_rollback.sql` — rollback aman (diuji).
- `backend/scripts/buat-pemilik.js` — pembuatan akun Pemilik yang aman.
- `backend/scripts/uji-ui-kontrak.js` — uji kontrak JSON yang dipakai layar frontend.
- `backend/scripts/uji-p0.js`, `backend/scripts/uji-p1.js` — suite uji (lihat §9).
- `backend/migrations/arsip_migration_midtrans.sql`, `arsip_migration_midtrans_payment.sql` — arsip migration lama.

**Diubah:**
- `backend/routes/auth.js` — register hanya `Pegawai`; `GET /auth/pengguna` & `PUT /auth/pengguna/:id/role` (khusus Pemilik; tidak bisa menurunkan role sendiri).
- `backend/routes/produk.js` — `khususPemilik` untuk POST/PUT/DELETE, dukungan `stok_minimum`, `arah` pada riwayat stok.
- `backend/routes/transaksi.js` — validasi jumlah, hitung harga/subtotal backend, `kanal`, `FOR UPDATE`, insert `riwayat_stok` dengan `arah`, idempotensi stok.
- `backend/services/notifikasiService.js` — `notifStok` memakai `stok_minimum`.
- `backend/app.js` — mount `barang-masuk` & `laporan`.
- `backend/schema.sql` — acuan struktur terkini (kolom baru, tabel `barang_masuk`, indeks, CHECK).
- `backend/.env.example` — dokumentasi variabel + peringatan konsistensi Sandbox/Production.
- `backend/.gitignore`, `backend/package.json`, `backend/package-lock.json`.

---

## 6. Perubahan Database dan Migration

**Backup:** `backup/db_frozzy_backup.sql` (dibuat sebelum migration).

**Migration:** `backend/migrations/001_penyesuaian_srs.sql` (sudah diterapkan ke `db_frozzy`):

| Objek | Perubahan |
|-------|-----------|
| `produk` | + kolom `stok_minimum INT NOT NULL DEFAULT 10` |
| `riwayat_stok` | `jumlah_stok` diubah `varchar(25)` → `INT`; + kolom `arah VARCHAR(10)` (`masuk`/`keluar`); data lama dikonversi & arah dikoreksi (85 baris, 0 tidak konsisten) |
| `barang_masuk` | tabel baru (restock): `id_masuk, id_produk, id_user, jumlah_masuk, stok_sebelum, stok_sesudah, keterangan, tgl_masuk` |
| `transaksi` | + kolom `kanal VARCHAR(10) NOT NULL DEFAULT 'Toko'` (kolom lama `kanal_penjualan` dipertahankan) |
| `transaksi` | + indeks `idx_transaksi_tgl (tgl_transaksi, status_pembayaran)` |
| CHECK constraints | `chk_produk_stok_positif` (stok ≥ 0), `chk_detail_jumlah_positif` (jumlah > 0), `chk_transaksi_total_positif` (total ≥ 0), `chk_masuk_jumlah_positif` (jumlah masuk > 0) |

**Rollback:** `backend/migrations/001_rollback.sql`.
- **Diuji** pada **salinan** database (`db_frozzy_rollback_test`): exit code 0, seluruh kolom/tabel/CHECK yang ditambahkan terhapus, `jumlah_stok` kembali `varchar`, dan **data tetap utuh** (12 users, 9 produk, 71 transaksi, 98 riwayat). 
- Catatan kompatibilitas: MariaDB 10.4 memakai `ALTER TABLE ... DROP CONSTRAINT` (bukan `DROP CHECK`); bug ini **ditemukan & diperbaiki** saat pengujian rollback.

**Arsip:** `Aset/Database/frozzy_db.sql` → `Aset/Database/arsip/frozzy_db.ARSIP.sql` (ditandai arsip, bukan panduan instalasi).

---

## 7. Endpoint API Baru/Diubah

| Method | Endpoint | Fungsi | Role |
|--------|----------|--------|------|
| POST | `/auth/register` | Registrasi (selalu `Pegawai`; `role` diabaikan) | publik |
| GET | `/auth/pengguna` | Daftar pengguna | Pemilik |
| PUT | `/auth/pengguna/:id/role` | Ubah role pengguna (tidak bisa menurunkan diri sendiri) | Pemilik |
| GET | `/produk` | Lihat katalog | login (Pegawai & Pemilik) |
| POST | `/produk` | Tambah produk | Pemilik |
| PUT | `/produk/:id` | Ubah produk (termasuk `stok_minimum`, lokasi) | Pemilik |
| DELETE | `/produk/:id` | Hapus produk | Pemilik |
| POST | `/transaksi` | Buat transaksi (Tunai), hitung total backend, `kanal` opsional | login |
| GET | `/transaksi` | Riwayat transaksi | login (Pegawai: miliknya; Pemilik: semua) |
| GET | `/transaksi/:id` | Detail transaksi | login |
| POST | `/api/midtrans/create` | Buat pembayaran digital (Core API; `metode: 'QRIS'` atau `'Transfer'`) | login |
| GET | `/api/midtrans/status/:orderId` | Cek status ke Midtrans | login |
| POST | `/api/midtrans/notification` | Callback/webhook Midtrans (verifikasi signature & nominal) | publik (divalidasi signature) |
| GET | `/barang-masuk/produk` | Daftar produk + stok untuk form restock | login |
| POST | `/barang-masuk` | Catat barang masuk (stok bertambah) | Pemilik |
| GET | `/barang-masuk` | Riwayat barang masuk | Pemilik |
| GET | `/laporan/harian` | Laporan omzet harian | Pemilik |
| GET | `/laporan/mingguan` | Laporan 7 hari + ringkasan per hari | Pemilik |
| GET | `/laporan/rentang` | Laporan rentang tanggal | Pemilik |

---

## 8. Hasil Pengujian per Fitur

| No | Fitur | Metode Uji | Hasil | Status |
|----|-------|------------|-------|--------|
| 1 | Registrasi hanya Pegawai | HTTP `POST /auth/register` dengan `role:'Pemilik'` (uji-p0) | Tersimpan `Pegawai` | SELESAI DAN TERUJI |
| 2 | Promosi role hanya Pemilik | HTTP `PUT /auth/pengguna/:id/role` sebagai Pegawai vs Pemilik (uji-p0) | Pegawai 403; Pemilik 200 | SELESAI DAN TERUJI |
| 3 | Guard tulis produk | HTTP POST/PUT/DELETE `/produk` sebagai Pegawai (uji-p0) | 403 | SELESAI DAN TERUJI |
| 3b | Tambah & hapus produk (alur UI hapus-produk-sukses) | HTTP `POST /produk` lalu `DELETE /produk/:id` (Pemilik) | 201 buat, 200 hapus, hilang dari daftar | SELESAI DAN TERUJI |
| 4 | Stok tidak negatif & jumlah>0 | HTTP `POST /transaksi` jumlah 0/negatif/melebihi stok (uji-p0) | 400/409 sesuai | SELESAI DAN TERUJI |
| 5 | Harga/subtotal dihitung backend | Kirim harga palsu di body (uji-p0) | Diabaikan; pakai harga DB | SELESAI DAN TERUJI |
| 6 | Konkurensi stok (row lock) | 2 transaksi paralel 10 pcs dari sisa 17 (uji-p0) | 1×201 + 1×409, stok akhir 7 | SELESAI DAN TERUJI |
| 7 | Kanal Toko/Online | HTTP `POST /transaksi` `kanal:Online` & tanpa kanal | Tersimpan Online; default Toko | SELESAI DAN TERUJI |
| 8 | Pembayaran Tunai → Lunas | HTTP `POST /transaksi` Tunai (uji-endpoint) | 201, status Lunas, stok −1 | SELESAI DAN TERUJI |
| 9 | QRIS via Core API | HTTP `POST /api/midtrans/create` `metode:QRIS` (sandbox) | 201, `qr_string` ada | SELESAI DAN TERUJI |
| 10 | Transfer VA via Core API | HTTP `POST /api/midtrans/create` `metode:Transfer` (sandbox) | 201, `va_number` ada | SELESAI DAN TERUJI |
| 11 | QRIS/VA tidak menandai Lunas | `GET /api/midtrans/status/:orderId` setelah buat (uji-endpoint) | `Pending`, stok tidak berubah | SELESAI DAN TERUJI |
| 12 | Webhook settlement idempoten | `POST /api/midtrans/notification` settlement 2× (uji-webhook) | Lunas, stok −1 hanya sekali | SELESAI DAN TERUJI |
| 13 | Webhook tolak nominal/signature salah | `POST /api/midtrans/notification` salah (uji-webhook) | 400 / 403 | SELESAI DAN TERUJI |
| 14 | Restock menambah stok | `POST /barang-masuk` (uji-p1, uji-ui-kontrak) | 201, stok 600→603, riwayat tercatat | SELESAI DAN TERUJI |
| 15 | Restock khusus Pemilik | `POST /barang-masuk` sebagai Pegawai | 403 | SELESAI DAN TERUJI |
| 16 | Laporan harian = agregasi SQL | Bandingkan API vs `SUM` SQL (uji-p1) | Sama (mis. omzet 2.916.000) | SELESAI DAN TERUJI |
| 17 | Laporan mingguan 7 baris | `GET /laporan/mingguan` (uji-p1) | 7 baris ringkasan harian | SELESAI DAN TERUJI |
| 18 | Transaksi non-Lunas tidak dihitung | Uji P1 dengan transaksi Pending | Tidak masuk omzet | SELESAI DAN TERUJI |
| 19 | Laporan khusus Pemilik | `GET /laporan/*` sebagai Pegawai | 403 | SELESAI DAN TERUJI |
| 20 | Kontrak JSON layar frontend | `uji-ui-kontrak.js` (Pemilik & Pegawai) | 13 & 7 lulus, field sesuai UI | SELESAI DAN TERUJI |
| 21 | Indikator stok menipis per-produk | Kode pakai `stok_minimum`; bundle sukses | Belum diuji tap di perangkat | SELESAI TETAPI BELUM TERUJI |
| 22 | Filter lokasi freezer | Kode + data DB; bundle sukses | Belum diuji tap di perangkat | SELESAI TETAPI BELUM TERUJI |
| 23 | Menu titik-tiga produk | Kode menu aksi nyata; bundle sukses | Belum diuji tap di perangkat | SELESAI TETAPI BELUM TERUJI |
| 24 | Struk PDF + bagikan/cetak | `utils/struk.js`; bundle sukses | Belum diuji di perangkat | SELESAI TETAPI BELUM TERUJI |
| 25 | Kirim struk ke email | Share sheet native (bisa ke app email) | Tidak ada API email khusus; belum diuji | SEBAGIAN SELESAI |
| 26 | Bundle Android (semua layar) | `npx expo export --platform android` | Sukses (4.5MB, tanpa error) | SELESAI DAN TERUJI |
| 27 | Rollback migration | Terapkan pada salinan DB | Exit 0, struktur kembali, data utuh | SELESAI DAN TERUJI |
| 28 | Lint frontend | `npx expo lint` | File baru bersih; 4 error lama (bukan pekerjaan ini) | SEBAGIAN SELESAI |

---

## 9. Bukti Pengujian

Semua bukti di bawah berasal dari **request HTTP nyata** ke server `localhost:3000`
yang berjalan di atas `db_frozzy`.

**a) Suite P0 (keamanan, stok, konkurensi) — `node scripts/uji-p0.js`**
```
PASS  role hasil register = Pegawai -> role=Pegawai
PASS  konkurensi: tepat 1 sukses & 1 ditolak (409) -> 201=1 409=1
PASS  stok akhir tidak negatif -> stok=7 (awal sisa 17)
=== HASIL: 25 lulus, 0 gagal ===
```

**b) Suite P1 (restock & laporan) — `node scripts/uji-p1.js`**
```
PASS  mingguan: 7 baris ringkasan harian -> baris=7
PASS  omzet mingguan = SQL agregasi -> API=2916000 SQL=2916000
=== HASIL: 21 lulus, 0 gagal ===
```

**c) Kontrak JSON layar frontend — `node scripts/uji-ui-kontrak.js`**
```
PASS  GET /barang-masuk/produk -> 200
PASS    item punya field yang dipakai UI -> id=6 nama=Bakso Sapi Super 500g stok=600
PASS  POST /barang-masuk -> 201 -> stok 600 -> 603
PASS  GET /barang-masuk -> 200 -> terbaru: Bakso Sapi Super 500g +3
PASS  GET /laporan/harian -> 200 -> omzet=2946000 trx=25 produk=90
PASS  baris transaksi punya field UI -> Tunai/Toko/1 item oleh Diagnosa Endpoint
PASS  ringkasan_harian tepat 7 baris
=== HASIL: 13 lulus, 0 gagal ===
```
(sebagai Pegawai: `POST /barang-masuk`, `/laporan/harian`, `/laporan/mingguan` → **403**)

**d) Midtrans Core API (sandbox) — `node scripts/uji-endpoint.js`**
```
QRIS  : HTTP 201  payment_type=qris  qr_string=ada (250 karakter)
VA BCA: HTTP 201  payment_type=bank_transfer  va_number=ada (23 digit)
status QRIS/VA: Pending -> stok tidak berubah (7 -> 7)
TUNAI: HTTP 201 status=Lunas -> stok 7 -> 6
```

**e) Webhook & idempotensi — `node scripts/uji-webhook.js <ORDER> settlement accept`**
```
webhook-1: HTTP 200 {"ok":true,"status":"Lunas"}  -> stok 6 -> 5
webhook-2 (duplikat): HTTP 200                    -> stok tetap 5 (idempoten)
nominal-salah: HTTP 400 {"pesan":"Nominal tidak sesuai"}
signature-salah: HTTP 403 {"pesan":"Signature tidak valid"}
```

**f) Bundle Android — `npx expo export --platform android`**
```
› android bundles (1): _expo/static/js/android/entry-...hbc (4.5MB)
Exported: .export-check
```

**g) Rollback migration (pada salinan DB)**
```
Rollback 001 selesai.
produk.stok_minimum(harus 0) 0 | riwayat_stok.arah 0 | transaksi.kanal 0
barang_masuk tabel 0 | jumlah_stok varchar(harus 1) 1 | check tersisa 0
data setelah rollback: users=12 produk=9 transaksi=71 riwayat=98 (utuh)
```

**h) Lint frontend — `npx expo lint`**
```
✖ 12 problems (4 errors, 8 warnings)
File baru (barang-masuk.js, laporan.js, struk.js): 0 masalah.
4 error tersisa berasal dari file lama (tambah-produk, edit-produk, penjualan, BOM sign-in).
```

---

## 10. Masalah Tersisa

1. **Kredensial Midtrans belum konsisten** — `.env` masih mencampur Server Key Sandbox dengan Client/Signature Key Production (BLM-01, BLM-02). Runtime aman (Core API hanya butuh Server Key) tetapi **wajib dirotasi/cleanup** oleh admin. Tidak diubah otomatis agar tidak merusak akses.
2. **Webhook asli dari dashboard Midtrans** belum diuji karena butuh URL publik (tunnel). Simulasi payload bertanda-tangan valid sudah diuji (BLM-03).
3. **Uji UI di perangkat Android** (tap, kamera barcode, share sheet) belum dilakukan; hanya bundle yang diverifikasi (BLM-04).
4. **Error lint lama** pada file di luar cakupan pekerjaan dibiarkan (BLM-05).
5. **Data uji** beberapa akun (`uji.*@frozzy.test`) tetap ada karena direferensikan transaksi; akun uji tanpa transaksi sudah dihapus.

---

## 11. Status US-01 s.d. US-12

Status: `SELESAI DAN TERUJI` / `SELESAI TETAPI BELUM TERUJI` / `SEBAGIAN SELESAI` / `BELUM SELESAI` / `TIDAK TERMASUK RUANG LINGKUP`

| Kode | Deskripsi | Prioritas SRS | Status | Catatan |
|------|-----------|---------------|--------|---------|
| US-01 | Catat transaksi penjualan offline (stok berkurang real-time) | Must | SELESAI DAN TERUJI | Tunai 201 → stok −1; validasi & row lock teruji (uji-p0/endpoint). |
| US-02 | Sinkron stok Shopee | Must | TIDAK TERMASUK RUANG LINGKUP | Integrasi marketplace tidak dibuat (SRS §5.1 & prioritas Won't). |
| US-03 | Lihat & kelola stok terpusat | Must | SELESAI DAN TERUJI | CRUD produk (Pemilik) + lihat (semua) teruji (uji-p0). |
| US-04 | Pilih metode pembayaran cash/transfer | Should | SELESAI DAN TERUJI | Tunai, QRIS, Transfer Bank; Core API teruji (uji-endpoint). |
| US-05 | Kirim struk ke email | Should | SEBAGIAN SELESAI | Struk PDF + share sheet (bisa ke app email) ada; pengiriman email via API khusus belum dibuat & belum diuji perangkat. |
| US-06 | Perbarui harga jual | Could | SELESAI DAN TERUJI | `PUT /produk/:id` (Pemilik) teruji (uji-p0). |
| US-07 | Riwayat transaksi | Could | SELESAI DAN TERUJI | `GET /transaksi` + filter lanjutan di UI; API teruji. |
| US-08 | Laporan harian/mingguan | Could | SELESAI DAN TERUJI | Agregasi SQL, hanya Lunas (uji-p1). |
| US-09 | Indikator stok menipis | Could | SELESAI TETAPI BELUM TERUJI | Pakai `stok_minimum` per produk; logika backend & bundle OK; belum diuji tap di perangkat. |
| US-10 | Pengelompokan lokasi freezer | Could | SELESAI TETAPI BELUM TERUJI | Filter lokasi dari DB di UI; bundle OK; belum diuji perangkat. |
| US-11 | Pencatatan restock | Won't | SELESAI DAN TERUJI | `POST /barang-masuk` menambah stok + riwayat (uji-p1/kontrak). |
| US-12 | Integrasi Gojek/Grab | Won't | TIDAK TERMASUK RUANG LINGKUP | Di luar ruang lingkup (SRS §5.1). |

---

## 12. Status Fungsi F1 s.d. F9

SRS Tahap 2 hanya mendefinisikan **F1–F3** (F4–F9 tidak ada di dokumen; pada kerangka laporan hanya placeholder).

| Kode | Nama Fungsi | Status | Keterangan |
|------|-------------|--------|------------|
| F1 | Pencatatan Transaksi Penjualan Offline (US-01) | SELESAI DAN TERUJI | Transaksi mengurangi stok real-time, teruji. |
| F2 | Pengelolaan Data Stok Barang Terpusat (US-02) | SEBAGIAN SELESAI | Stok terpusat & CRUD teruji; **sinkronisasi Shopee (inti F2 di SRS) tidak dibuat** (di luar ruang lingkup). |
| F3 | Pengelolaan Data Stok Terpusat (US-03) | SELESAI DAN TERUJI | Lihat/kelola stok terpusat teruji. |
| F4 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |
| F5 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |
| F6 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |
| F7 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |
| F8 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |
| F9 | — (tidak didefinisikan di SRS) | TIDAK TERMASUK RUANG LINGKUP | Tidak ada di SRS. |

> Catatan konsistensi SRS: §5.1 "Batasan Ruang Lingkup" mencantumkan metode cash/transfer,
> laporan harian/mingguan, indikator stok menipis, pencatatan barang masuk, dan pengelompokan
> lokasi freezer sebagai **tidak termasuk ruang lingkup**, padahal US-04/US-08/US-09/US-10/US-11
> menyebutkannya sebagai kebutuhan. Fitur-fitur ini **sudah ada** di aplikasi dan dilaporkan
> di atas sesuai bukti uji; SRS sebaiknya diselaraskan.

---

## 13. Rekomendasi Berikutnya

1. **Rotasi & selaraskan kredensial Midtrans** di `.env` (Server + Client + Signature Key semuanya Sandbox, atau semuanya Production) lalu hapus `MIDTRANS_SIGNATURE_KEY` Production yang lama.
2. **Uji webhook asli** dengan URL publik (ngrok/cloudflared) dari dashboard Midtrans untuk memvalidasi signature nyata, bukan hanya simulasi.
3. **Uji UI di perangkat Android fisik**: alur kasir, filter produk/lokasi, menu titik-tiga, restock, laporan, dan bagikan/cetak struk.
4. **Bersihkan error lint lama** (`react-hooks/set-state-in-effect` di `tambah-produk.js`, `edit-produk.js`, `penjualan.js`, BOM `sign-in`) agar CI bersih.
5. **Selaraskan SRS §5.1** dengan US-04/US-08/US-09/US-10/US-11 agar tidak kontradiktif.
6. Bila US-05 dituntut sebagai pengiriman email otomatis, tambahkan endpoint + template email struk di backend memakai `emailService` yang sudah ada.
7. **Commit perubahan** (saat ini seluruh pekerjaan masih di working tree) dengan pesan yang merujuk FND-xxx.
8. Pertimbangkan **cron/endpoint** untuk menandai transaksi `Expired` berdasarkan `midtrans_expiry_time` agar riwayat transaksi bersih dari data menggantung.

---

## 14. Lanjutan: Fitur Lokasi Produk & Share Struk (Android + iOS)

Bagian ini menambahkan dua fitur yang diminta: **lokasi penyimpanan produk**
(kode rak rak yang dibaca pegawai di freezer) dan **share struk** yang benar-benar
berfungsi di Android maupun iOS.

### 14.1 Alur Lokasi Produk

Format kode lokasi baku (sama persis di backend & frontend):

```
FZ-<FREEZER>-<RAK>      contoh: FZ-A02-R01, FZ-B03-R12
  FREEZER : 1-6 huruf/angka  (A01, B02, FRZ1)
  RAK     : huruf R + 1-4 angka (R01, R12)
```

| Tahap | Yang dikerjakan |
|-------|----------------|
| Basis data | Migration `002_lokasi_produk.sql`: kolom `kode_lokasi`, `nama_freezer`, `kode_rak`, `keterangan`, `dibuat_pada` + UNIQUE + CHECK format. Baris lama di-backfill (`Freezer Zone A-02` → `FZ-A02-R01`). Rollback `002_lokasi_produk_rollback.sql`. |
| Backend | `GET /produk/lokasi`, `/produk/lokasi/freezer`, `/produk/lokasi/cari`, `/produk/lokasi/kode/:kode`, `GET|PUT /produk/:id/lokasi`. `POST`/`PUT /produk` menerima `kode_lokasi`. Item transaksi ikut membawa `kode_lokasi` untuk struk. |
| Frontend | `utils/lokasi.js` (aturan format, normalisasi, gabungan freezer+rak), `services/produkService.js` (endpoint lokasi), `ProductContext.ubahLokasi()`. Form **Tambah Produk** & **Edit Produk** punya input lokasi; katalog & filter memakai kode rak; lokasi tampil di katalog, detail produk, layar kasir, detail transaksi, dan struk. |

**Keputusan penting:** perubahan lokasi memakai endpoint khusus `PUT /produk/:id/lokasi`,
**bukan** `PUT /produk/:id`. Dengan begitu harga, stok, dan riwayat transaksi tidak
pernah ikut berubah karena memindahkan rak — hal ini diuji secara eksplisit.

### 14.2 Share Struk (Android + iOS)

| Masalah sebelumnya | Perbaikan |
|-------------------|-----------|
| Tombol "Download Struk PDF" di layar sukses memanggil `Print.printAsync` (dialog cetak), **bukan** share sheet | Diubah jadi dua tombol: **Bagikan Struk** (share sheet native) & **Cetak / Simpan PDF**. Keduanya memakai satu sumber struk (`utils/struk.js`). |
| Layar sukses menggambar HTML struk sendiri (duplikat) | Duplikat dihapus; layar sukses memakai `utils/struk.js` yang sama dengan detail transaksi. |
| Share sheet tidak dicek sebelum dipanggil | `Sharing.isAvailableAsync()` dicek dulu; di web tombol disembunyikan (berbagi file lokal tidak didukung di web). |
| Opsi share tidak lengkap | `mimeType` (Android) **dan** `UTI` (iOS) dipasang bersamaan agar share sheet menampilkan aplikasi yang tepat. |
| Error share/print melempar exception tanpa pesan | Semua fungsi mengembalikan `{ ok, uri, dibagikan, pesan }`; pembatalan pengguna tidak dianggap error. |
| Struk tidak menyebut lokasi rak | Baris produk di struk mencantumkan `Lokasi: FZ-A02-R01` agar kasir tahu barang dari rak mana. |

### 14.3 Bukti Pengujian Lanjutan

```
uji-lokasi.js          -> 39 lulus, 0 gagal   (endpoint lokasi, permission, transaksi)
uji-lokasi-frontend.js -> 32 lulus, 0 gagal   (kontrak payload frontend <-> backend)
uji-lokasi-sync.js     -> 30 lulus, 0 gagal   (pola regex backend == frontend)
uji-struk.js           -> 29 lulus, 0 gagal   (isi struk, escape HTML, nama file)
uji-migration-002.js   -> 28 lulus, 0 gagal   (migration, idempotensi, rollback)
=== TOTAL: 158 lulus, 0 gagal ===
```

Regresi (suite lama tetap hijau):

```
uji-p0.js          -> 25 lulus, 0 gagal
uji-p1.js          -> 21 lulus, 0 gagal
uji-ui-kontrak.js  ->  7 lulus, 0 gagal
```

Pemeriksaan frontend:

```
npx expo lint                     -> 12 problems (4 errors, 8 warnings)
                                    (identik dengan baseline sebelum pekerjaan ini)
npx expo export --platform android --platform ios
  android bundles (1): entry-*.hbc (4.5MB)
  ios bundles (1):     entry-*.hbc (4.2MB)
```

### 14.4 Temuan Baru yang Diperbaiki (FND-019)

Migration 002 yang sudah ada sebelumnya memiliki bug: untuk nama lokasi yang
tidak punya pola huruf+angka (mis. `"Tanpa Angka"`), `REGEXP_SUBSTR` mengembalikan
**string kosong** (bukan `NULL`). Syarat `IS NOT NULL` karena itu tidak menyaringnya,
sehingga dibuat kode tidak valid `FZ--R01` yang melanggar CHECK constraint —
artinya migration akan **gagal dijalankan** pada data lokasi seperti itu.

Perbaikan: syarat backfill ditambah `AND REGEXP_SUBSTR(...) <> ''`.
Diuji di `uji-migration-002.js` dengan skenario nama tanpa pola huruf+angka.

### 14.5 Yang Masih Perlu Dijalankan di Perangkat Fisik

Bundle Android & iOS berhasil diekspor dan logikanya sudah diuji otomatis, tetapi
bagian berikut **hanya bisa dipastikan di perangkat nyata**:

1. Share sheet benar-benar terbuka dan aplikasi WhatsApp/email muncul (Android & iOS).
2. Dialog print & simpan PDF benar-benar menghasilkan berkas PDF.
3. Kamera pemindai barcode tetap berfungsi setelah perubahan form produk.
4. Tampilan input lokasi di layar kecil (HP) tidak terpotong.


