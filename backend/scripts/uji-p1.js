// Uji P1: restock barang masuk (FND-005) & laporan penjualan (FND-003).
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}`;
let lulus = 0; let gagal = 0;
function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}
async function req(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

// Token Pemilik & Pegawai
const [pemilik] = await pool.query("SELECT id,email,nama,role FROM users WHERE role='Pemilik' LIMIT 1");
const [pegawai] = await pool.query("SELECT id,email,nama,role FROM users WHERE role='Pegawai' LIMIT 1");
function tok(u) {
  return jwt.sign({ email: u.email, nama: u.nama, role: u.role }, process.env.JWT_SECRET, {
    subject: String(u.id), expiresIn: '10m', issuer: 'frozzy-mobile-api', audience: 'frozzy-mobile-app', algorithm: 'HS256',
  });
}
const tPemilik = tok(pemilik[0]);
const tPegawai = tok(pegawai[0]);

console.log('\n=== 4. RESTOCK / BARANG MASUK (FND-005) ===');
const [produk] = await pool.query('SELECT id_produk, nama_produk, stok_terakhir, stok_minimum FROM produk ORDER BY id_produk LIMIT 1');
const idP = produk[0].id_produk;
const stokAwal = produk[0].stok_terakhir;

const produkPegawai = await req('GET', '/barang-masuk/produk', { token: tPegawai });
cek('Pegawai GET /barang-masuk/produk -> 200', produkPegawai.status === 200, `HTTP ${produkPegawai.status} ${produkPegawai.data?.length} produk`);

const restockPegawai = await req('POST', '/barang-masuk', { token: tPegawai, body: { id_produk: idP, jumlah_masuk: 5 } });
cek('Pegawai POST /barang-masuk -> 403', restockPegawai.status === 403, `HTTP ${restockPegawai.status}`);

const restockNol = await req('POST', '/barang-masuk', { token: tPemilik, body: { id_produk: idP, jumlah_masuk: 0 } });
cek('Restock jumlah 0 -> 400', restockNol.status === 400, `HTTP ${restockNol.status}: ${restockNol.data?.pesan}`);

const restockValid = await req('POST', '/barang-masuk', {
  token: tPemilik, body: { id_produk: idP, jumlah_masuk: 25, keterangan: 'Uji restock otomatis' },
});
cek('Pemilik POST /barang-masuk -> 201', restockValid.status === 201, `HTTP ${restockValid.status}`);
cek('stok_sebelum & stok_sesudah tercatat', restockValid.data?.stok_sebelum === stokAwal && restockValid.data?.stok_sesudah === stokAwal + 25, `${restockValid.data?.stok_sebelum} -> ${restockValid.data?.stok_sesudah}`);

const [stokDb] = await pool.query('SELECT stok_terakhir FROM produk WHERE id_produk = ?', [idP]);
cek('stok di DB bertambah 25', stokDb[0].stok_terakhir === stokAwal + 25, `${stokAwal} -> ${stokDb[0].stok_terakhir}`);

const [riwayatMasuk] = await pool.query('SELECT jumlah_stok, arah FROM riwayat_stok WHERE id_produk = ? ORDER BY id_riwayat DESC LIMIT 1', [idP]);
cek('riwayat_stok mencatat masuk=25', riwayatMasuk[0]?.jumlah_stok === 25 && riwayatMasuk[0]?.arah === 'masuk', JSON.stringify(riwayatMasuk[0]));

const produkHilangRestock = await req('POST', '/barang-masuk', { token: tPemilik, body: { id_produk: 999999, jumlah_masuk: 5 } });
cek('Restock produk tidak ada -> 404', produkHilangRestock.status === 404, `HTTP ${produkHilangRestock.status}`);

const riwayatPegawai = await req('GET', '/barang-masuk', { token: tPegawai });
cek('Pegawai GET /barang-masuk -> 403', riwayatPegawai.status === 403, `HTTP ${riwayatPegawai.status}`);

const riwayatPemilik = await req('GET', '/barang-masuk', { token: tPemilik });
cek('Pemilik GET /barang-masuk -> 200', riwayatPemilik.status === 200, `HTTP ${riwayatPemilik.status} ${riwayatPemilik.data?.length} baris`);
cek('riwayat berisi petugas & keterangan', !!riwayatPemilik.data?.[0]?.petugas, `petugas=${riwayatPemilik.data?.[0]?.petugas}`);

console.log('\n=== 5. LAPORAN PENJUALAN (FND-003) ===');
const harianPegawai = await req('GET', '/laporan/harian', { token: tPegawai });
cek('Pegawai GET /laporan/harian -> 403', harianPegawai.status === 403, `HTTP ${harianPegawai.status}`);

const harian = await req('GET', '/laporan/harian', { token: tPemilik });
cek('Pemilik GET /laporan/harian -> 200', harian.status === 200, `HTTP ${harian.status}`);

// Bandingkan dengan agregasi SQL langsung (independen)
const hariIni = new Date();
const awalHari = new Date(hariIni); awalHari.setHours(0, 0, 0, 0);
const akhirHari = new Date(hariIni); akhirHari.setHours(23, 59, 59, 999);
const [cocokOmzet] = await pool.query(
  "SELECT COALESCE(SUM(total_transaksi),0) omzet, COUNT(*) j FROM transaksi WHERE tgl_transaksi BETWEEN ? AND ? AND status_pembayaran='Lunas'",
  [awalHari, akhirHari]
);
const [cocokProduk] = await pool.query(
  "SELECT COALESCE(SUM(d.jumlah_transaksi),0) jp FROM detail_transaksi d JOIN transaksi t ON t.id_transaksi=d.id_transaksi WHERE t.tgl_transaksi BETWEEN ? AND ? AND t.status_pembayaran='Lunas'",
  [awalHari, akhirHari]
);
cek('omzet harian = SQL agregasi', harian.data?.omzet === Number(cocokOmzet[0].omzet), `API=${harian.data?.omzet} SQL=${cocokOmzet[0].omzet}`);
cek('jumlah transaksi harian = SQL agregasi', harian.data?.jumlah_transaksi === Number(cocokOmzet[0].j), `API=${harian.data?.jumlah_transaksi} SQL=${cocokOmzet[0].j}`);
cek('jumlah produk harian = SQL agregasi', harian.data?.jumlah_produk === Number(cocokProduk[0].jp), `API=${harian.data?.jumlah_produk} SQL=${cocokProduk[0].jp}`);

// Pastikan transaksi non-Lunas tidak ikut dihitung
const [pendingAda] = await pool.query("SELECT COUNT(*) j FROM transaksi WHERE status_pembayaran <> 'Lunas' AND tgl_transaksi BETWEEN ? AND ?", [awalHari, akhirHari]);
const [semuaTrx] = await pool.query("SELECT COUNT(*) j FROM transaksi WHERE tgl_transaksi BETWEEN ? AND ?", [awalHari, akhirHari]);
cek('laporan mengecualikan non-Lunas', harian.data?.jumlah_transaksi === Number(semuaTrx[0].j) - Number(pendingAda[0].j), `semua=${semuaTrx[0].j} non-lunas=${pendingAda[0].j} dilaporkan=${harian.data?.jumlah_transaksi}`);

const mingguan = await req('GET', '/laporan/mingguan', { token: tPemilik });
cek('Pemilik GET /laporan/mingguan -> 200', mingguan.status === 200, `HTTP ${mingguan.status}`);
cek('mingguan: 7 baris ringkasan harian', mingguan.data?.ringkasan_harian?.length === 7, `baris=${mingguan.data?.ringkasan_harian?.length}`);

const [cocokMinggu] = await pool.query(
  "SELECT COALESCE(SUM(total_transaksi),0) omzet FROM transaksi WHERE DATE(tgl_transaksi) BETWEEN DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND CURDATE() AND status_pembayaran='Lunas'"
);
cek('omzet mingguan = SQL agregasi', mingguan.data?.omzet === Number(cocokMinggu[0].omzet), `API=${mingguan.data?.omzet} SQL=${cocokMinggu[0].omzet}`);

const rentang = await req('GET', '/laporan/rentang?dari=2026-01-01&sampai=2026-12-31', { token: tPemilik });
cek('Pemilik GET /laporan/rentang -> 200', rentang.status === 200, `HTTP ${rentang.status} omzet=${rentang.data?.omzet}`);

console.log(`\n=== HASIL: ${lulus} lulus, ${gagal} gagal ===`);
await pool.end();
process.exit(gagal > 0 ? 1 : 0);
