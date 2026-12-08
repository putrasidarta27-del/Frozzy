// scripts/uji-lokasi.js
// Uji fitur Lokasi Penyimpanan Produk (migration 002).
// Butuh server backend berjalan (npm start) dan database db_frozzy.
//
// Yang diuji:
//   1. Daftar lokasi & detail lokasi
//   2. Cari lokasi berdasarkan kode lokasi
//   3. Filter produk berdasarkan freezer
//   4. Tambah produk dengan kode lokasi baru
//   5. Ubah kode lokasi produk (edit)
//   6. Validasi format kode lokasi (ditolak bila salah)
//   7. Pegawai boleh MELIHAT lokasi
//   8. Pegawai TIDAK boleh mengubah lokasi (permission tetap terjaga)
//   9. Lokasi terlihat saat memilih produk untuk transaksi
//  10. Transaksi & stok TIDAK berubah karena perubahan lokasi
//
// Jalankan: node scripts/uji-lokasi.js

import 'dotenv/config';
import { pool } from '../db.js';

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
// Siapkan token Pemilik & Pegawai langsung dari database (tanpa password)
// ------------------------------------------------------------------
import jwt from 'jsonwebtoken';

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
const kodeUjiA = `FZ-T${cap.slice(0, 2)}-R01`;
const kodeUjiB = `FZ-T${cap.slice(2, 4)}-R02`;
const barcodeUji = `UJI-LOK-${cap}`.slice(0, 20);

let idProdukUji = null;

try {
  // ============================================================
  console.log('\n[1] Daftar & detail lokasi');
  // ============================================================
  const daftar = await req('GET', '/produk/lokasi', { token: tokenPegawai });
  cek('GET /produk/lokasi -> 200', daftar.status === 200, `HTTP ${daftar.status}`);
  cek('daftar lokasi berbentuk array', Array.isArray(daftar.data), `${daftar.data?.length} baris`);
  cek('setiap lokasi punya kode_lokasi', (daftar.data || []).every((l) => 'kode_lokasi' in l));
  const lokasiLama = (daftar.data || []).find((l) => l.kode_lokasi === 'FZ-A02-R01');
  cek('lokasi lama ter-migrasi ke FZ-A02-R01', !!lokasiLama, lokasiLama?.nama_lokasi);

  if (lokasiLama) {
    const detail = await req('GET', `/produk/lokasi/kode/${lokasiLama.kode_lokasi}`, { token: tokenPegawai });
    cek('GET /produk/lokasi/kode/FZ-A02-R01 -> 200', detail.status === 200);
    cek('detail berisi nama_freezer & kode_rak',
      detail.data?.nama_freezer === 'A02' && detail.data?.kode_rak === 'R01',
      `${detail.data?.nama_freezer}/${detail.data?.kode_rak}`);
    cek('detail berisi jumlah_produk', typeof detail.data?.jumlah_produk === 'number',
      String(detail.data?.jumlah_produk));
  }

  const tidakAda = await req('GET', '/produk/lokasi/kode/FZ-ZZ9-R99', { token: tokenPegawai });
  cek('kode lokasi tidak dikenal -> 404', tidakAda.status === 404, `HTTP ${tidakAda.status}`);

  // ============================================================
  console.log('\n[2] Cari lokasi berdasarkan kode');
  // ============================================================
  const cari = await req('GET', '/produk/lokasi/cari?kode=A02', { token: tokenPegawai });
  cek('GET /produk/lokasi/cari?kode=A02 -> 200', cari.status === 200);
  cek('hasil pencarian memuat FZ-A02-R01',
    (cari.data || []).some((l) => l.kode_lokasi === 'FZ-A02-R01'));
  const cariKosong = await req('GET', '/produk/lokasi/cari', { token: tokenPegawai });
  cek('cari tanpa parameter -> 400', cariKosong.status === 400, `HTTP ${cariKosong.status}`);

  // ============================================================
  console.log('\n[3] Filter produk berdasarkan freezer');
  // ============================================================
  const freezer = await req('GET', '/produk/lokasi/freezer', { token: tokenPegawai });
  cek('GET /produk/lokasi/freezer -> 200', freezer.status === 200);
  cek('daftar freezer memuat A02', (freezer.data || []).some((f) => f.freezer === 'A02'),
    JSON.stringify(freezer.data?.[0] || null));

  const filterA02 = await req('GET', '/produk/lokasi?freezer=A02', { token: tokenPegawai });
  cek('filter ?freezer=A02 hanya mengembalikan freezer A02',
    (filterA02.data || []).length > 0 && (filterA02.data || []).every((l) => l.nama_freezer === 'A02'),
    `${filterA02.data?.length} lokasi`);

  // ============================================================
  console.log('\n[4] Tambah produk dengan kode lokasi');
  // ============================================================
  const tambah = await req('POST', '/produk', {
    token: tokenPemilik,
    body: {
      nama_produk: `Produk Uji Lokasi ${cap}`,
      barcode: barcodeUji,
      harga_jual: 12345,
      stok_terakhir: 7,
      stok_minimum: 2,
      kategori: 'Frozen Food',
      kode_lokasi: kodeUjiA,
    },
  });
  cek('POST /produk dengan kode lokasi baru -> 201', tambah.status === 201, `HTTP ${tambah.status} ${tambah.data?.pesan || ''}`);
  idProdukUji = tambah.data?.id_produk || null;
  cek('produk baru menyimpan kode_lokasi', tambah.data?.kode_lokasi === kodeUjiA, String(tambah.data?.kode_lokasi));
  cek('produk baru menyimpan nama_freezer hasil parsing',
    tambah.data?.nama_freezer === kodeUjiA.split('-')[1], String(tambah.data?.nama_freezer));

  const tanpaKode = await req('POST', '/produk', {
    token: tokenPemilik,
    body: {
      nama_produk: `Tanpa Lokasi ${cap}`,
      barcode: `UJI-NOLOK-${cap}`.slice(0, 20),
      harga_jual: 1000,
      stok_terakhir: 1,
      kategori: 'Frozen Food',
    },
  });
  cek('produk tanpa kode lokasi ditolak -> 400', tanpaKode.status === 400, `HTTP ${tanpaKode.status}`);

  const formatSalah = await req('POST', '/produk', {
    token: tokenPemilik,
    body: {
      nama_produk: `Format Salah ${cap}`,
      barcode: `UJI-SALAH-${cap}`.slice(0, 20),
      harga_jual: 1000,
      stok_terakhir: 1,
      kategori: 'Frozen Food',
      kode_lokasi: 'XX-99',
    },
  });
  cek('format kode lokasi salah ditolak -> 400', formatSalah.status === 400, formatSalah.data?.pesan);

  // ============================================================
  console.log('\n[5] Ubah kode lokasi produk (edit)');
  // ============================================================
  if (idProdukUji) {
    const ubah = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
      token: tokenPemilik,
      body: { kode_lokasi: kodeUjiB },
    });
    cek('PUT /produk/:id/lokasi -> 200', ubah.status === 200, `HTTP ${ubah.status}`);
    cek('kode lokasi produk berubah', ubah.data?.kode_lokasi === kodeUjiB, String(ubah.data?.kode_lokasi));
    cek('stok TIDAK berubah karena ubah lokasi', ubah.data?.stok_terakhir === 7, String(ubah.data?.stok_terakhir));
    cek('harga TIDAK berubah karena ubah lokasi', Number(ubah.data?.harga_jual) === 12345, String(ubah.data?.harga_jual));

    const lihat = await req('GET', `/produk/${idProdukUji}/lokasi`, { token: tokenPegawai });
    cek('GET /produk/:id/lokasi -> 200', lihat.status === 200);
    cek('lokasi produk sesuai hasil edit', lihat.data?.kode_lokasi === kodeUjiB, String(lihat.data?.kode_lokasi));

    const ubahFormatSalah = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
      token: tokenPemilik,
      body: { kode_lokasi: 'FZ--' },
    });
    cek('ubah ke format salah ditolak -> 400', ubahFormatSalah.status === 400, ubahFormatSalah.data?.pesan);

    const ubahKosong = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
      token: tokenPemilik,
      body: { kode_lokasi: '' },
    });
    cek('ubah ke kode kosong ditolak -> 400', ubahKosong.status === 400, ubahKosong.data?.pesan);

    const produkHilang = await req('PUT', '/produk/99999999/lokasi', {
      token: tokenPemilik,
      body: { kode_lokasi: kodeUjiA },
    });
    cek('produk tidak ada -> 404', produkHilang.status === 404, `HTTP ${produkHilang.status}`);
  }

  // ============================================================
  console.log('\n[6] Hak akses Pegawai');
  // ============================================================
  const pegawaiLihat = await req('GET', '/produk/lokasi', { token: tokenPegawai });
  cek('Pegawai BOLEH melihat daftar lokasi', pegawaiLihat.status === 200, `HTTP ${pegawaiLihat.status}`);

  if (idProdukUji) {
    const pegawaiUbah = await req('PUT', `/produk/${idProdukUji}/lokasi`, {
      token: tokenPegawai,
      body: { kode_lokasi: kodeUjiA },
    });
    cek('Pegawai TIDAK boleh mengubah lokasi -> 403', pegawaiUbah.status === 403, `HTTP ${pegawaiUbah.status}`);

    const [cekLokasi] = await pool.query(
      'SELECT kode_lokasi FROM produk p JOIN lokasi l ON l.id_lokasi=p.id_lokasi WHERE p.id_produk=?',
      [idProdukUji]
    );
    cek('kode lokasi tidak berubah setelah Pegawai ditolak',
      cekLokasi[0]?.kode_lokasi === kodeUjiB, String(cekLokasi[0]?.kode_lokasi));
  }

  const tanpaToken = await req('GET', '/produk/lokasi');
  cek('tanpa login -> 401', tanpaToken.status === 401, `HTTP ${tanpaToken.status}`);

  // ============================================================
  console.log('\n[7] Lokasi terlihat saat memilih produk untuk transaksi');
  // ============================================================
  const semuaProduk = await req('GET', '/produk', { token: tokenPegawai });
  const produkUji = (semuaProduk.data || []).find((p) => p.id_produk === idProdukUji);
  cek('daftar produk memuat kode_lokasi', !!produkUji?.kode_lokasi, String(produkUji?.kode_lokasi));
  cek('daftar produk memuat nama_freezer', !!produkUji?.nama_freezer, String(produkUji?.nama_freezer));

  // ============================================================
  console.log('\n[8] Transaksi & stok tidak terpengaruh');
  // ============================================================
  if (idProdukUji) {
    const [stok0] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk=?', [idProdukUji]);
    const trx = await req('POST', '/transaksi', {
      token: tokenPegawai,
      body: {
        metode: 'Tunai',
        kanal: 'Toko',
        items: [{ id_produk: idProdukUji, jumlah: 2 }],
      },
    });
    cek('POST /transaksi dengan produk ber-lokasi -> 201', trx.status === 201,
      `HTTP ${trx.status} ${trx.data?.pesan || ''}`);
    if (trx.status === 201) {
      const detail = await req('GET', `/transaksi/${trx.data.id_transaksi}`, { token: tokenPegawai });
      const itemTrx = (detail.data?.items || [])[0];
      cek('item transaksi membawa kode_lokasi', itemTrx?.kode_lokasi === kodeUjiB, String(itemTrx?.kode_lokasi));
      cek('total transaksi tetap dihitung normal',
        Number(trx.data.total_transaksi) === 12345 * 2, String(trx.data.total_transaksi));

      const [stok1] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk=?', [idProdukUji]);
      cek('stok berkurang sesuai jumlah terjual (7 -> 5)',
        stok0[0].stok_terakhir === 7 && stok1[0].stok_terakhir === 5,
        `${stok0[0].stok_terakhir} -> ${stok1[0].stok_terakhir}`);

      const [tetap] = await pool.query(
        'SELECT kode_lokasi FROM produk p JOIN lokasi l ON l.id_lokasi=p.id_lokasi WHERE p.id_produk=?',
        [idProdukUji]
      );
      cek('lokasi tetap sama setelah transaksi', tetap[0]?.kode_lokasi === kodeUjiB);

      // Bersihkan transaksi uji (detail_transaksi lalu transaksi) agar DB tetap bersih.
      await pool.query('DELETE FROM detail_transaksi WHERE id_transaksi=?', [trx.data.id_transaksi]);
      await pool.query('DELETE FROM transaksi WHERE id_transaksi=?', [trx.data.id_transaksi]);
    }
  }
} finally {
  // Bersihkan produk & lokasi buatan uji
  if (idProdukUji) {
    await pool.query('DELETE FROM riwayat_stok WHERE id_produk=?', [idProdukUji]);
    await pool.query('DELETE FROM produk WHERE id_produk=?', [idProdukUji]);
  }
  await pool.query("DELETE FROM lokasi WHERE kode_lokasi IN (?, ?)", [kodeUjiA, kodeUjiB]);
  await pool.end();
}

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
