// Skrip diagnosa integrasi pembayaran Frozzy.
// Jalankan dari folder backend: node scripts/cek-pembayaran.js
// Skrip ini TIDAK mengubah data transaksi, hanya membaca konfigurasi, tabel, dan produk.
import 'dotenv/config';
import { pool } from '../db.js';

const wajibTransaksi = ['order_id_midtrans', 'status_pembayaran', 'midtrans_payment_type', 'midtrans_bank', 'midtrans_va_number', 'midtrans_qr_string', 'midtrans_expiry_time'];
let gagal = 0;

function lapor(ok, pesan) {
  if (!ok) gagal++;
  console.log(`${ok ? 'OK  ' : 'GAGAL'} ${pesan}`);
}

try {
  await pool.query('SELECT 1');
  lapor(true, 'Koneksi database');

  const [kolom] = await pool.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="transaksi"'
  );
  const ada = new Set(kolom.map((k) => k.COLUMN_NAME));
  for (const k of wajibTransaksi) lapor(ada.has(k), `Kolom transaksi.${k}`);

  const [detail] = await pool.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="detail_transaksi"'
  );
  const kolomDetail = detail.map((k) => k.COLUMN_NAME);
  for (const k of ['id_transaksi', 'id_produk', 'jumlah_transaksi', 'harga_satuan', 'subtotal']) {
    lapor(kolomDetail.includes(k), `Kolom detail_transaksi.${k}`);
  }

  const [riwayat] = await pool.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="riwayat_stok"'
  );
  lapor(riwayat.length > 0, `Tabel riwayat_stok (${riwayat.map((k) => k.COLUMN_NAME).join(', ')})`);

  const [produk] = await pool.query('SELECT COUNT(*) AS jumlah, SUM(stok_terakhir) AS stok FROM produk');
  lapor(Number(produk[0].jumlah) > 0, `Data produk tersedia: ${produk[0].jumlah} produk, total stok ${produk[0].stok}`);

  lapor(!!process.env.MIDTRANS_SERVER_KEY, 'MIDTRANS_SERVER_KEY terisi');
  lapor(!!process.env.MIDTRANS_CLIENT_KEY, 'MIDTRANS_CLIENT_KEY terisi');
  lapor(process.env.MIDTRANS_IS_PRODUCTION !== 'true', `MIDTRANS_IS_PRODUCTION=${process.env.MIDTRANS_IS_PRODUCTION ?? '(kosong)'} (harus false untuk Sandbox)`);
  lapor(!!process.env.JWT_SECRET, 'JWT_SECRET terisi');

  const [status] = await pool.query(
    'SELECT status_pembayaran, COUNT(*) AS jumlah FROM transaksi GROUP BY status_pembayaran'
  );
  console.log('Ringkasan status transaksi:', status.map((s) => `${s.status_pembayaran}=${s.jumlah}`).join(', ') || '(belum ada transaksi)');
} catch (e) {
  gagal++;
  console.error('ERROR', e.message);
} finally {
  await pool.end();
}

console.log(gagal === 0 ? '\nSemua pemeriksaan lolos.' : `\n${gagal} pemeriksaan gagal.`);
process.exitCode = gagal === 0 ? 0 : 1;
