// Uji P0: registrasi role, pembatasan akses produk, integritas stok transaksi.
// Jalankan: node scripts/uji-p0.js
import 'dotenv/config';
import { pool } from '../db.js';

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}`;
const stempel = Date.now();
let lulus = 0; let gagal = 0;

function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}

async function req(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) { payload = form; } else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

async function login(email, password) {
  const r = await req('POST', '/auth/login', { body: { email, password } });
  return r.data?.token;
}

// ---- Siapkan akun ----
console.log('\n=== 1. REGISTRASI & ROLE (FND-007) ===');
const emailPegawai = `uji.pegawai.${stempel}@frozzy.test`;
const emailCobaPemilik = `uji.cobapemilik.${stempel}@frozzy.test`;

const regPegawai = await req('POST', '/auth/register', {
  body: { nama: 'Uji Pegawai', email: emailPegawai, password: 'UjiPegawai123!' },
});
cek('register pegawai 201', regPegawai.status === 201, `HTTP ${regPegawai.status}`);
cek('role hasil register = Pegawai', regPegawai.data?.role === 'Pegawai', `role=${regPegawai.data?.role}`);

// Percobaan membuat akun Pemilik lewat registrasi publik HARUS diabaikan
const regCobaPemilik = await req('POST', '/auth/register', {
  body: { nama: 'Uji Coba Pemilik', email: emailCobaPemilik, password: 'UjiCoba123!', role: 'Pemilik' },
});
cek('register dengan role=Pemilik tetap jadi Pegawai', regCobaPemilik.data?.role === 'Pegawai', `role=${regCobaPemilik.data?.role}`);

const [cekDb] = await pool.query('SELECT role FROM users WHERE email = ?', [emailCobaPemilik]);
cek('role di database = Pegawai (bukan Pemilik)', cekDb[0]?.role === 'Pegawai', `db role=${cekDb[0]?.role}`);

// ---- Ambil akun Pemilik yang sudah ada untuk uji hak akses ----
const [pemilikRows] = await pool.query("SELECT id, email FROM users WHERE role='Pemilik' LIMIT 1");
const idPemilik = pemilikRows[0]?.id;
console.log(`  (akun Pemilik yang dipakai untuk uji: id=${idPemilik})`);

const tokenPegawai = await login(emailPegawai, 'UjiPegawai123!');
cek('login pegawai dapat token', !!tokenPegawai);

// Buat token Pemilik sementara lewat JWT langsung (khusus uji lokal) bila password tidak diketahui
import jwt from 'jsonwebtoken';
const [pemilikFull] = await pool.query("SELECT id, email, nama, role FROM users WHERE role='Pemilik' LIMIT 1");
const tokenPemilik = jwt.sign(
  { email: pemilikFull[0].email, nama: pemilikFull[0].nama, role: pemilikFull[0].role },
  process.env.JWT_SECRET,
  { subject: String(pemilikFull[0].id), expiresIn: '10m', issuer: 'frozzy-mobile-api', audience: 'frozzy-mobile-app', algorithm: 'HS256' }
);

console.log('\n=== 2. PEMBATASAN AKSES PRODUK (FND-008) ===');
const [produkAsli] = await pool.query('SELECT id_produk, nama_produk, stok_terakhir FROM produk ORDER BY id_produk LIMIT 1');
const idProduk = produkAsli[0].id_produk;

const [kat] = await pool.query('SELECT nama_kategori FROM kategori ORDER BY id_kategori LIMIT 1');
const [lok] = await pool.query('SELECT nama_lokasi FROM lokasi ORDER BY id_lokasi LIMIT 1');
const KATEGORI_UJI = kat[0].nama_kategori;
const LOKASI_UJI = lok[0].nama_lokasi;

const formTambah = new FormData();
formTambah.append('nama_produk', 'Produk Uji Pegawai');
formTambah.append('barcode', `UJI-${stempel}`);
formTambah.append('harga_jual', '10000');
formTambah.append('stok_terakhir', '5');
formTambah.append('kategori', KATEGORI_UJI);
formTambah.append('lokasi', LOKASI_UJI);

const tambahPegawai = await req('POST', '/produk', { token: tokenPegawai, form: formTambah });
cek('Pegawai POST /produk -> 403', tambahPegawai.status === 403, `HTTP ${tambahPegawai.status}`);

const editPegawai = await req('PUT', `/produk/${idProduk}`, { token: tokenPegawai, body: { nama_produk: 'Diubah Pegawai' } });
cek('Pegawai PUT /produk/:id -> 403', editPegawai.status === 403, `HTTP ${editPegawai.status}`);

const hapusPegawai = await req('DELETE', `/produk/${idProduk}`, { token: tokenPegawai });
cek('Pegawai DELETE /produk/:id -> 403', hapusPegawai.status === 403, `HTTP ${hapusPegawai.status}`);

const getPegawai = await req('GET', '/produk', { token: tokenPegawai });
cek('Pegawai GET /produk -> 200 (boleh lihat)', getPegawai.status === 200, `HTTP ${getPegawai.status}`);

const tanpaToken = await req('GET', '/produk');
cek('Tanpa token GET /produk -> 401', tanpaToken.status === 401, `HTTP ${tanpaToken.status}`);

const ubahRoleSendiri = await req('PUT', `/auth/pengguna/${(await pool.query('SELECT id FROM users WHERE email=?', [emailPegawai]))[0][0].id}/role`, {
  token: tokenPegawai, body: { role: 'Pemilik' },
});
cek('Pegawai ubah role sendiri -> 403', ubahRoleSendiri.status === 403, `HTTP ${ubahRoleSendiri.status}`);

const daftarPenggunaPegawai = await req('GET', '/auth/pengguna', { token: tokenPegawai });
cek('Pegawai GET /auth/pengguna -> 403', daftarPenggunaPegawai.status === 403, `HTTP ${daftarPenggunaPegawai.status}`);

// Pemilik boleh menambah produk
const formTambahPemilik = new FormData();
formTambahPemilik.append('nama_produk', `Produk Uji Pemilik ${stempel}`);
formTambahPemilik.append('barcode', `UJIP-${stempel}`);
formTambahPemilik.append('harga_jual', '15000');
formTambahPemilik.append('stok_terakhir', '20');
formTambahPemilik.append('kategori', KATEGORI_UJI);
formTambahPemilik.append('lokasi', LOKASI_UJI);
const tambahPemilik = await req('POST', '/produk', { token: tokenPemilik, form: formTambahPemilik });
cek('Pemilik POST /produk -> 201', tambahPemilik.status === 201, `HTTP ${tambahPemilik.status} id=${tambahPemilik.data?.id_produk}`);
const idProdukUji = tambahPemilik.data?.id_produk;

console.log('\n=== 3. INTEGRITAS STOK & TRANSAKSI (FND-013) ===');
const [stokAwal] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk = ?', [idProdukUji]);

const jmlNol = await req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: idProdukUji, jumlah: 0 }] } });
cek('jumlah = 0 -> 400', jmlNol.status === 400, `HTTP ${jmlNol.status}: ${jmlNol.data?.pesan}`);

const jmlNegatif = await req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: idProdukUji, jumlah: -5 }] } });
cek('jumlah negatif -> 400', jmlNegatif.status === 400, `HTTP ${jmlNegatif.status}: ${jmlNegatif.data?.pesan}`);

const jmlLebih = await req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: idProdukUji, jumlah: 99999 }] } });
cek('jumlah melebihi stok -> 409', jmlLebih.status === 409, `HTTP ${jmlLebih.status}: ${jmlLebih.data?.pesan}`);

const produkHilang = await req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: 999999, jumlah: 1 }] } });
cek('produk tidak ditemukan -> 404', produkHilang.status === 404, `HTTP ${produkHilang.status}`);

const metodeSalah = await req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Bitcoin', items: [{ id_produk: idProdukUji, jumlah: 1 }] } });
cek('metode tidak valid -> 400', metodeSalah.status === 400, `HTTP ${metodeSalah.status}`);

// Stok harus tetap tidak berubah setelah semua kegagalan
const [stokSetelahGagal] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk = ?', [idProdukUji]);
cek('stok tidak berubah setelah transaksi gagal', stokSetelahGagal[0].stok_terakhir === stokAwal[0].stok_terakhir, `${stokAwal[0].stok_terakhir} -> ${stokSetelahGagal[0].stok_terakhir}`);

// Transaksi valid: kanal Online
const trxValid = await req('POST', '/transaksi', {
  token: tokenPegawai, body: { metode: 'Tunai', kanal: 'Online', items: [{ id_produk: idProdukUji, jumlah: 3 }] },
});
cek('transaksi valid kanal Online -> 201', trxValid.status === 201, `HTTP ${trxValid.status}`);
cek('kanal tersimpan = Online', trxValid.data?.kanal === 'Online', `kanal=${trxValid.data?.kanal}`);

const [stokSetelahJual] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk = ?', [idProdukUji]);
cek('stok berkurang tepat 3', stokAwal[0].stok_terakhir - stokSetelahJual[0].stok_terakhir === 3, `${stokAwal[0].stok_terakhir} -> ${stokSetelahJual[0].stok_terakhir}`);

// Riwayat stok tercatat dengan arah 'keluar'
const [riwayat] = await pool.query(
  'SELECT jumlah_stok, arah FROM riwayat_stok WHERE id_produk = ? ORDER BY id_riwayat DESC LIMIT 1', [idProdukUji]
);
cek('riwayat_stok jumlah=3 arah=keluar', riwayat[0]?.jumlah_stok === 3 && riwayat[0]?.arah === 'keluar', JSON.stringify(riwayat[0]));

// Uji dua transaksi bersamaan (overselling) pada produk stok 17 sisa
console.log('  (uji konkurensi: 2 transaksi masing-masing 10 dari stok sisa)');
const sisaStok = stokSetelahJual[0].stok_terakhir; // 17
const [hasilA, hasilB] = await Promise.all([
  req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: idProdukUji, jumlah: 10 }] } }),
  req('POST', '/transaksi', { token: tokenPegawai, body: { metode: 'Tunai', items: [{ id_produk: idProdukUji, jumlah: 10 }] } }),
]);
const [stokAkhir] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk = ?', [idProdukUji]);
const sukses = [hasilA, hasilB].filter((r) => r.status === 201).length;
const gagalStok = [hasilA, hasilB].filter((r) => r.status === 409).length;
cek('konkurensi: tepat 1 sukses & 1 ditolak (409)', sukses === 1 && gagalStok === 1, `201=${sukses} 409=${gagalStok}`);
cek('stok akhir tidak negatif', stokAkhir[0].stok_terakhir >= 0, `stok=${stokAkhir[0].stok_terakhir} (awal sisa ${sisaStok})`);

// ---- Bersihkan produk uji ----
if (idProdukUji) {
  const [pakai] = await pool.query('SELECT COUNT(*) j FROM detail_transaksi WHERE id_produk = ?', [idProdukUji]);
  if (pakai[0].j > 0) {
    console.log(`  (produk uji ${idProdukUji} dipakai transaksi uji, dibiarkan agar riwayat konsisten)`);
  }
}

console.log(`\n=== HASIL: ${lulus} lulus, ${gagal} gagal ===`);
await pool.end();
process.exit(gagal > 0 ? 1 : 0);
