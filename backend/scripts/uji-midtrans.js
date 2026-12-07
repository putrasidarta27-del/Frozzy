// Uji langsung ke Midtrans Core API memakai credential di .env.
// Hanya status HTTP dan pesan error Midtrans yang dicetak; key tidak pernah ditampilkan.
// Jalankan: node scripts/uji-midtrans.js
import 'dotenv/config';
import midtransClient from 'midtrans-client';

const isProduction = String(process.env.MIDTRANS_IS_PRODUCTION).trim().toLowerCase() === 'true';
const serverKey = (process.env.MIDTRANS_SERVER_KEY || '').trim();
const clientKey = (process.env.MIDTRANS_CLIENT_KEY || '').trim();

console.log(`Endpoint Core API : ${isProduction ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2'}`);
console.log(`Mode             : ${isProduction ? 'PRODUCTION' : 'SANDBOX'}`);
console.log(`Server Key       : ${serverKey ? `tersedia (${serverKey.length} karakter, prefix ${serverKey.slice(0, 6)})` : 'KOSONG'}`);

if (!serverKey) {
  console.error('MIDTRANS_SERVER_KEY kosong. Isi dulu di backend/.env lalu ulangi.');
  process.exit(1);
}

const core = new midtransClient.CoreApi({ isProduction, serverKey, clientKey });
const orderId = `DIAG-${Date.now()}`;
const body = {
  payment_type: 'qris',
  qris: { acquirer: 'gopay' },
  transaction_details: { order_id: orderId, gross_amount: 1000 },
  item_details: [{ id: 'diag', price: 1000, quantity: 1, name: 'Diagnosa' }],
};

try {
  const res = await core.charge(body);
  console.log('HASIL: charge BERHASIL');
  console.log(`  transaction_status = ${res.transaction_status}`);
  console.log(`  payment_type       = ${res.payment_type}`);
  console.log(`  ada qr_string      = ${Boolean(res.qr_string)}`);
  console.log(`  order_id           = ${res.order_id}`);
  console.log(`CATATAN: transaksi diagnosa ${res.order_id} dibuat di Midtrans, abaikan/tidak dibayar.`);
} catch (e) {
  const httpStatus = e?.httpCode ?? e?.ApiResponse?.status_code ?? 'tidak diketahui';
  const msg = e?.ApiResponse?.status_message || e?.ApiResponse?.error_messages?.join(', ') || e?.message;
  console.error(`HASIL: charge GAGAL (HTTP ${httpStatus})`);
  console.error(`  Pesan Midtrans: ${msg}`);
  if (String(httpStatus) === '401') {
    console.error('  Arti: Server Key tidak dikenali oleh endpoint yang dipakai.');
    console.error('  Sandbox  -> key harus berawalan "SB-Mid-server-", mode MIDTRANS_IS_PRODUCTION=false');
    console.error('  Production -> key berawalan "Mid-server-", mode MIDTRANS_IS_PRODUCTION=true');
  }
  if (String(httpStatus) === '406') {
    console.error('  Arti: kredensial valid, tetapi payment channel belum diaktifkan untuk akun ini.');
    console.error('  Aktifkan QRIS/Bank Transfer di Dashboard Midtrans > Settings > Payment Channels.');
  }
  process.exitCode = 1;
}
