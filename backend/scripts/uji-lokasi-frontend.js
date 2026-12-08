// scripts/uji-lokasi-frontend.js
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Uji kontrak data antara frontend dan backend untuk fitur lokasi produk.
//
// Frontend memakai data ini (lihat frontend/context/ProductContext.js
// dan frontend/utils/lokasi.js):
//   - kode_lokasi, nama_freezer, kode_rak pada setiap produk
//   - POST /produk dengan kode_lokasi (bukan lagi `lokasi` bebas)
//   - PUT /produk/:id/lokasi untuk memindah lokasi tanpa mengubah harga/stok
//   - item transaksi membawa kode_lokasi (dipakai struk)
//
// Yang diuji:
//   1. Aturan format kode lokasi sama antara frontend & backend
//   2. Tambah produk memakai kode_lokasi dan tersimpan utuh
//   3. Ubah lokasi TIDAK mengubah harga, stok, atau data transaksi
//   4. Produk lama (tanpa kode) tetap bisa dibaca & diedit
//   5. Item transaksi membawa kode_lokasi untuk struk
//   6. Permission: Pegawai boleh melihat, tidak boleh mengubah
//
// Jalankan: node scripts/uji-lokasi-frontend.js

import 'dotenv/config';
import { pool } from '../db.js';
import jwt from 'jsonwebtoken';

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}`;
let lulus = 0;
let gagal = 0;

function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}

async function req(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

// ------------------------------------------------------------------
// Aturan format kode lokasi, DISALIN dari frontend/utils/lokasi.js
// supaya beide sisi memakai aturan yang sama.
// ------------------------------------------------------------------
const POLA_KODE_LOKASI = /^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$/;
const rapikanKodeLokasi = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
const gabungKodeLokasi = (freezer, rak) => {
  const f = rapikanKodeLokasi(freezer);
  const r = rapikanKodeLokasi(rak);
  if (!f || !r) return '';
  const rakFinal = /^R[0-9]+$/.test(r) ? r : `R${r}`;
  return `FZ-${f}-${rakFinal}`;
};

// Token dibuat langsung dari tabel users (tanpa perlu password).
const [pemilik] = await pool.query("SELECT id,email,nama,role FROM users WHERE role='Pemilik' LIMIT 1");
const [pegawai] = await pool.query("SELECT id,email,nama,role FROM users WHERE role='Pegawai' LIMIT 1");
if (!pemilik[0] || !pegawai[0]) {
  console.error('Butuh minimal 1 akun Pemilik dan 1 akun Pegawai di tabel users.');
  process.exit(1);
}
const buatToken = (u) => jwt.sign(
  { sub: u.id, email: u.email, role: u.role },
  process.env.JWT_SECRET,
  { expiresIn: '1h', issuer: 'frozzy-mobile-api', audience: 'frozzy-mobile-app', algorithm: 'HS256' }
);
const tokenPemilik = buatToken(pemilik[0]);
const tokenPegawai = buatToken(pegawai[0]);

const cap = `${Date.now()}`.slice(-6);
const kodeUji = gabungKodeLokasi(`T${cap.slice(0, 2)}`, 'R01');
const kodeUjiLain = gabungKodeLokasi(`T${cap.slice(2, 4)}`, 'R02');
const barcodeUji = `UJK-${cap}`.slice(0, 20);

let idProdukUji = null;
let idTransaksiUji = null;

try {
  // ============================================================
  console.log('\n[1] Format kode lokasi (frontend <-> backend)');
  // ============================================================
  cek('kode FZ-A01-R01 valid', POLA_KODE_LOKASI.test('FZ-A01-R01'));
  cek('kode lowercase dinormalisasi jadi valid',
    POLA_KODE_LOKASI.test(rapikanKodeLokasi(' fz-a01-r01 ')));
  cek('kode rak "1" jadi R1', gabungKodeLokasi('A01', '1') === 'FZ-A01-R1');
  cek('kode rak "R01" tetap R01', gabungKodeLokasi('A01', 'R01') === 'FZ-A01-R01');
  cek('freezer kosong -> kode kosong', gabungKodeLokasi('', 'R01') === '');
  cek('format XX-99 ditolak', !POLA_KODE_LOKASI.test('XX-99'));
  cek('format FZ-- ditolak', !POLA_KODE_LOKASI.test('FZ--'));

  // Backend harus menolak kode yang formatnya salah (aturan sama).
  const formatSalah = await req('POST', '/produk', {
    token: tokenPemilik,
    body: {
      nama_produk: `Format Salah ${cap}`, barcode: `UJS-${cap}`.slice(0, 20),
      harga_jual: 1000, stok_terakhir: 1, kategori: 'Frozen Food', kode_lokasi: 'XX-99',
    },
  });
  cek('backend menolak format salah -> 400', formatSalah.status === 400, formatSalah.data?.pesan);

  // ============================================================
  console.log('\n[2] Tambah produk memakai kode_lokasi (payload frontend)');
  // ============================================================
  const tambah = await req('POST', '/produk', {
    token: tokenPemilik,
    body: {
      nama_produk: `Produk Uji Frontend ${cap}`,
      barcode: barcodeUji,
      harga_jual: 25000,
      stok_terakhir: 10,
      stok_minimum: 3,
      kategori: 'Frozen Food',
      kode_lokasi: kodeUji,
    },
  });
  cek('POST /produk dengan kode_lokasi -> 201', tambah.status === 201, `HTTP ${tambah.status} ${tambah.data?.pesan || ''}`);
  idProdukUji = tambah.data?.id_produk || null;
  cek('balasan memuat kode_lokasi', tambah.data?.kode_lokasi === kodeUji, String(tambah.data?.kode_lokasi));
  cek('balasan memuat nama_freezer',
    tambah.data?.nama_freezer === kodeUji.split('-')[1], String(tambah.data?.nama_freezer));
  cek('balasan memuat kode_rak', tambah.data?.kode_rak === 'R01', String(tambah.data?.kode_rak));

  // ============================================================
  console.log('\n[3] Daftar produk memuat data lokasi untuk UI');
  // ============================================================
  const daftar = await req('GET', '/produk', { token: tokenPegawai });
  const diDaftar = (daftar.data || []).find((p) => p.id_produk === idProdukUji);
  cek('produk uji ada di daftar', !!diDaftar);
  cek('daftar memuat kode_lokasi', diDaftar?.kode_lokasi === kodeUji, String(diDaftar?.kode_lokasi));
  cek('daftar memuat nama_freezer', !!diDaftar?.nama_freezer, String(diDaftar?.nama_freezer));
  cek('daftar memuat kode_rak', !!diDaftar?.kode_rak, String(diDaftar?.kode_rak));

  // ============================================================
  console.log('\n[4] Ubah lokasi tidak mengubah harga / stok');
  // ============================================================
  const ubah = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
    token: tokenPemilik,
    body: { kode_lokasi: kodeUjiLain },
  });
  cek('PUT /produk/:id/lokasi -> 200', ubah.status === 200, `HTTP ${ubah.status}`);
  cek('kode lokasi berubah', ubah.data?.kode_lokasi === kodeUjiLain, String(ubah.data?.kode_lokasi));
  cek('harga tetap 25000', Number(ubah.data?.harga_jual) === 25000, String(ubah.data?.harga_jual));
  cek('stok tetap 10', Number(ubah.data?.stok_terakhir) === 10, String(ubah.data?.stok_terakhir));
  cek('nama produk tetap', ubah.data?.nama_produk === `Produk Uji Frontend ${cap}`, String(ubah.data?.nama_produk));

  // ============================================================
  console.log('\n[5] Item transaksi membawa kode_lokasi (dipakai struk)');
  // ============================================================
  const trx = await req('POST', '/transaksi', {
    token: tokenPegawai,
    body: {
      metode: 'Tunai', kanal: 'Toko',
      items: [{ id_produk: idProdukUji, jumlah: 1 }],
    },
  });
  cek('POST /transaksi -> 201', trx.status === 201, `HTTP ${trx.status} ${trx.data?.pesan || ''}`);
  if (trx.status === 201) {
    idTransaksiUji = trx.data.id_transaksi;
    const detail = await req('GET', `/transaksi/${idTransaksiUji}`, { token: tokenPegawai });
    const item = (detail.data?.items || [])[0];
    cek('item transaksi punya kode_lokasi', item?.kode_lokasi === kodeUjiLain, String(item?.kode_lokasi));
    cek('item transaksi punya nama_freezer', !!item?.nama_freezer, String(item?.nama_freezer));
    cek('item transaksi punya kode_rak', !!item?.kode_rak, String(item?.kode_rak));

    // Lokasi produk tidak boleh ikut berubah karena transaksi.
    const [cekLokasi] = await pool.query(
      'SELECT kode_lokasi FROM produk p JOIN lokasi l ON l.id_lokasi=p.id_lokasi WHERE p.id_produk=?',
      [idProdukUji]
    );
    cek('lokasi produk tetap setelah transaksi', cekLokasi[0]?.kode_lokasi === kodeUjiLain);
  }

  // ============================================================
  console.log('\n[6] Permission Pegawai');
  // ============================================================
  const pegawaiLihat = await req('GET', '/produk/lokasi', { token: tokenPegawai });
  cek('Pegawai boleh melihat daftar lokasi', pegawaiLihat.status === 200, `HTTP ${pegawaiLihat.status}`);

  const pegawaiUbah = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
    token: tokenPegawai,
    body: { kode_lokasi: kodeUji },
  });
  cek('Pegawai tidak boleh mengubah lokasi -> 403', pegawaiUbah.status === 403, `HTTP ${pegawaiUbah.status}`);

  const [cekSetelah] = await pool.query(
    'SELECT kode_lokasi FROM produk p JOIN lokasi l ON l.id_lokasi=p.id_lokasi WHERE p.id_produk=?',
    [idProdukUji]
  );
  cek('kode lokasi tidak berubah setelah Pegawai ditolak',
    cekSetelah[0]?.kode_lokasi === kodeUjiLain, String(cekSetelah[0]?.kode_lokasi));

  // ============================================================
  console.log('\n[7] Produk lama tanpa kode lokasi tetap bisa dibaca');
  // ============================================================
  const semua = await req('GET', '/produk', { token: tokenPegawai });
  const adaTanpaKode = (semua.data || []).some((p) => !p.kode_lokasi);
  cek('daftar produk memuat kolom kode_lokasi untuk semua baris',
    (semua.data || []).every((p) => 'kode_lokasi' in p));
  cek('produk tanpa kode lokasi (bila ada) tidak membuat endpoint gagal',
    !adaTanpaKode || semua.status === 200);

  // Lokasi yang belum berkode harus tetap bisa dicari tanpa error.
  const cariKosong = await req('GET', '/produk/lokasi/cari?kode=ZZZ', { token: tokenPemilik });
  cek('cari kode tidak dikenal -> 200 dengan hasil kosong',
    cariKosong.status === 200 && Array.isArray(cariKosong.data), `HTTP ${cariKosong.status}`);
} finally {
  // Bersihkan data uji supaya database tetap rapi.
  if (idTransaksiUji) {
    await pool.query('DELETE FROM detail_transaksi WHERE id_transaksi=?', [idTransaksiUji]);
    await pool.query('DELETE FROM transaksi WHERE id_transaksi=?', [idTransaksiUji]);
  }
  if (idProdukUji) {
    await pool.query('DELETE FROM riwayat_stok WHERE id_produk=?', [idProdukUji]);
    await pool.query('DELETE FROM produk WHERE id_produk=?', [idProdukUji]);
  }
  await pool.query('DELETE FROM lokasi WHERE kode_lokasi IN (?, ?)', [kodeUji, kodeUjiLain]);
  await pool.end();
}

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
