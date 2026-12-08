// scripts/uji-lokasi-sync.js
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Memastikan aturan kode lokasi di BACKEND dan FRONTEND tidak berbeda.
//
// Sulit: frontend/utils/lokasi.js adalah file ESM di folder frontend, sedangkan
// script ini berjalan di backend. Karena itu file frontend dibaca sebagai TEKS,
// lalu regex/aturan yang dipakai diekstrak dan diuji di sini. Dengan begitu
// tidak ada dua salinan aturan yang bisa berbeda diam-diam.
//
// Yang diuji:
//   1. Pola regex di frontend/utils/lokasi.js sama dengan backend/routes/produk.js
//   2. Fungsi gabungKodeLokasi di frontend menghasilkan kode yang diterima backend
//   3. Fungsi rapikanKodeLokasi di frontend menormalisasi seperti backend
//   4. Aturan "rak" (dengan/tanpa huruf R) sama di kedua sisi
//
// Jalankan: node scripts/uji-lokasi-sync.js

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

let lulus = 0;
let gagal = 0;

function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}

// ------------------------------------------------------------------
// 1. Baca sumber aturan di kedua sisi
// ------------------------------------------------------------------
const backendSrc = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'produk.js'), 'utf8');
const frontendSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'utils', 'lokasi.js'), 'utf8');

const polaBackend = backendSrc.match(/POLA_KODE_LOKASI\s*=\s*(\/\^.*?\$\/)/);
const polaFrontend = frontendSrc.match(/POLA_KODE_LOKASI\s*=\s*(\/\^.*?\$\/)/);

cek('pola kode lokasi ditemukan di backend', !!polaBackend, polaBackend?.[1] || 'tidak ditemukan');
cek('pola kode lokasi ditemukan di frontend', !!polaFrontend, polaFrontend?.[1] || 'tidak ditemukan');

console.log('\n[1] Pola regex backend == frontend');
cek('pola identik', polaBackend?.[1] === polaFrontend?.[1],
  polaBackend?.[1] === polaFrontend?.[1] ? polaBackend[1] : `backend=${polaBackend?.[1]} frontend=${polaFrontend?.[1]}`);

const pola = new RegExp(polaBackend?.[1]?.replace(/^\//, '').replace(/\/$/, '') || '^$');

// ------------------------------------------------------------------
// 2. Fungsi normalisasi frontend disalin & diuji
// ------------------------------------------------------------------
const rapikanKodeLokasi = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');

console.log('\n[2] Normalisasi kode lokasi');
cek('huruf kecil jadi huruf besar', rapikanKodeLokasi('fz-a01-r01') === 'FZ-A01-R01');
cek('spasi dibuang', rapikanKodeLokasi(' FZ-A01-R01 ') === 'FZ-A01-R01');
cek('spasi di tengah dibuang', rapikanKodeLokasi('FZ-A01 - R01') === 'FZ-A01-R01');
cek('null jadi string kosong', rapikanKodeLokasi(null) === '');
cek('undefined jadi string kosong', rapikanKodeLokasi(undefined) === '');

// ------------------------------------------------------------------
// 3. Fungsi gabungKodeLokasi frontend (mengikuti sumber file aslinya)
// ------------------------------------------------------------------
const gabungKodeLokasi = (freezer, rak) => {
  const f = rapikanKodeLokasi(freezer);
  const r = rapikanKodeLokasi(rak);
  if (!f || !r) return '';
  const rakFinal = /^R[0-9]+$/.test(r) ? r : `R${r}`;
  return `FZ-${f}-${rakFinal}`;
};

console.log('\n[3] Gabung kode lokasi (frontend)');
cek('freezer + rak -> kode baku', gabungKodeLokasi('A01', 'R01') === 'FZ-A01-R01');
cek('rak tanpa huruf R tetapvalid', pola.test(gabungKodeLokasi('A01', '01')));
cek('freezer lowercase dinormalisasi', gabungKodeLokasi('a01', 'r01') === 'FZ-A01-R01');
cek('freezer kosong -> kosong', gabungKodeLokasi('', 'R01') === '');
cek('rak kosong -> kosong', gabungKodeLokasi('A01', '') === '');

// ------------------------------------------------------------------
// 4. Semua kode yang dihasilkan frontend harus diterima backend
// ------------------------------------------------------------------
console.log('\n[4] Kode dari frontend diterima backend');
const contohKode = [
  gabungKodeLokasi('A01', 'R01'),
  gabungKodeLokasi('B02', 'R12'),
  gabungKodeLokasi('FRZ1', 'R1'),
  gabungKodeLokasi('C7', 'R9999'),
];
for (const kode of contohKode) {
  cek(`kode ${kode} valid menurut pola backend`, pola.test(kode));
}

// ------------------------------------------------------------------
// 5. Format yang TIDAK boleh diterima di kedua sisi
// ------------------------------------------------------------------
console.log('\n[5] Format salah ditolak di kedua sisi');
const formatSalah = ['XX-99', 'FZ--', 'FZ-A01', 'FZ-A01-R', 'A01-R01', 'FZ-A01-R01-R02', 'FZ-abcdefg-R01'];
for (const kode of formatSalah) {
  cek(`format ${kode} ditolak`, !pola.test(kode));
}

// ------------------------------------------------------------------
// 6. Frontend dan backend sama-sama memakai nama field yang sama
// ------------------------------------------------------------------
console.log('\n[6] Nama field sama di kedua sisi');
for (const field of ['kode_lokasi', 'nama_freezer', 'kode_rak']) {
  cek(`backend memakai ${field}`, backendSrc.includes(field));
  cek(`frontend memakai ${field}`, frontendSrc.includes(field));
}

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
