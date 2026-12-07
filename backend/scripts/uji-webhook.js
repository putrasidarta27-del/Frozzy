// Kirim notifikasi webhook tiruan ke backend sendiri untuk menguji idempotensi.
// Signature dihitung dari Server Key .env (tidak dicetak). Pakai HANYA di Sandbox.
// Jalankan: node scripts/uji-webhook.js <ORDER_ID> <transaction_status> [fraud_status]
import 'dotenv/config';
import crypto from 'crypto';
import { pool } from '../db.js';

const [orderId, transactionStatus = 'settlement', fraudStatus] = process.argv.slice(2);
if (!orderId) {
  console.error('Pemakaian: node scripts/uji-webhook.js <ORDER_ID> <status> [fraud]');
  process.exit(1);
}
const BASE = `http://127.0.0.1:${process.env.PORT || 3000}`;
const serverKey = String(process.env.MIDTRANS_SERVER_KEY).trim();
const [rows] = await pool.query('SELECT id_transaksi,total_transaksi,status_pembayaran FROM transaksi WHERE order_id_midtrans=?', [orderId]);
if (!rows[0]) { console.error('Order tidak ada di DB'); process.exit(1); }
const trx = rows[0];
const gross = `${trx.total_transaksi}.00`;
const statusCode = '200';
const signature = crypto.createHash('sha512').update(`${orderId}${statusCode}${gross}${serverKey}`).digest('hex');
const payload = { order_id: orderId, status_code: statusCode, gross_amount: gross, signature_key: signature, transaction_status: transactionStatus, fraud_status: fraudStatus };

async function kirim(label) {
  const res = await fetch(`${BASE}/api/midtrans/notification`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  console.log(`${label}: HTTP ${res.status} ${await res.text()}`);
}
async function cek(tag) {
  const [p] = await pool.query('SELECT stok_terakhir FROM produk p JOIN detail_transaksi d ON d.id_produk=p.id_produk WHERE d.id_transaksi=?', [trx.id_transaksi]);
  const [s] = await pool.query('SELECT status_pembayaran FROM transaksi WHERE id_transaksi=?', [trx.id_transaksi]);
  console.log(`  ${tag}: status=${s[0].status_pembayaran} stok=${p.map((x) => x.stok_terakhir).join(',')}`);
}

console.log(`order=${orderId} status_awal=${trx.status_pembayaran} total=${trx.total_transaksi}`);
await cek('sebelum');
await kirim('webhook-1');
await cek('sesudah-1');
await kirim('webhook-2 (duplikat)');
await cek('sesudah-2');

const salah = { ...payload, gross_amount: '1.00', signature_key: crypto.createHash('sha512').update(`${orderId}${statusCode}1.00${serverKey}`).digest('hex') };
const r2 = await fetch(`${BASE}/api/midtrans/notification`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(salah) });
console.log(`nominal-salah: HTTP ${r2.status} ${await r2.text()}`);

const r3 = await fetch(`${BASE}/api/midtrans/notification`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, signature_key: 'deadbeef' }) });
console.log(`signature-salah: HTTP ${r3.status} ${await r3.text()}`);

await pool.end();
