// Uji charge QRIS dan Bank Transfer (VA) ke Midtrans Sandbox memakai credential di .env.
// Hanya status HTTP, transaction_status, dan ada/tidaknya qr_string / va_number yang dicetak.
// Nilai credential dan isi QR/VA tidak pernah ditampilkan penuh.
// Jalankan: node scripts/uji-pembayaran.js
import 'dotenv/config';
import midtransClient from 'midtrans-client';

const isProduction = String(process.env.MIDTRANS_IS_PRODUCTION ?? 'false').trim().toLowerCase() === 'true';
const serverKey = String(process.env.MIDTRANS_SERVER_KEY ?? '').trim();
const clientKey = String(process.env.MIDTRANS_CLIENT_KEY ?? '').trim();
const endpoint = isProduction ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2';

console.log(`Endpoint      : ${endpoint}`);
console.log(`Mode          : ${isProduction ? 'PRODUCTION' : 'SANDBOX'}`);
console.log(`Server Key    : ${serverKey ? `tersedia (${serverKey.length} karakter, prefix ${serverKey.slice(0, 6)}...)` : 'KOSONG'}`);
console.log(`Prefix Sandbox: ${serverKey.startsWith('SB-Mid-server-')}`);
console.log(`Client Key    : ${clientKey ? `tersedia (${clientKey.length} karakter, prefix ${clientKey.slice(0, 6)}...)` : 'kosong'}\n`);

if (!serverKey) {
  console.error('MIDTRANS_SERVER_KEY kosong. Isi backend/.env lalu ulangi.');
  process.exit(1);
}

const core = new midtransClient.CoreApi({ isProduction, serverKey, clientKey });
let gagal = 0;

async function uji(label, body) {
  const orderId = `DIAG-${label}-${Date.now()}`;
  const payload = { ...body, transaction_details: { order_id: orderId, gross_amount: 1000 }, item_details: [{ id: 'diag', price: 1000, quantity: 1, name: 'Diagnosa' }] };
  try {
    const res = await core.charge(payload);
    const va = res.va_numbers?.[0];
    console.log(`[${label}] HTTP 200/201 - charge BERHASIL`);
    console.log(`  order_id           : ${res.order_id}`);
    console.log(`  transaction_status : ${res.transaction_status}`);
    console.log(`  payment_type       : ${res.payment_type}`);
    console.log(`  qr_string          : ${res.qr_string ? `ada (${res.qr_string.length} karakter)` : 'tidak ada'}`);
    console.log(`  bank               : ${va?.bank ?? res.bank ?? '-'}`);
    console.log(`  va_number          : ${va?.va_number ?? res.permata_va_number ?? 'tidak ada'}`);
    console.log(`  expiry_time        : ${res.expiry_time ?? '-'}`);
  } catch (e) {
    gagal++;
    const httpStatus = e?.httpCode ?? e?.ApiResponse?.status_code ?? e?.httpResponse?.statusCode ?? 'tidak diketahui';
    const rawMessage = e?.ApiResponse?.status_message || e?.ApiResponse?.error_messages?.join(', ') || e?.message;
    console.log(`[${label}] GAGAL - HTTP ${httpStatus}`);
    console.log(`  Pesan Midtrans : ${rawMessage}`);
    if (String(httpStatus) === '401') console.log('  Arti           : Server Key ditolak endpoint ini (cek prefix Sandbox vs Production).');
    if (String(httpStatus) === '406') console.log('  Arti           : channel pembayaran belum aktif di dashboard.');
    if (String(httpStatus) === '402') console.log('  Arti           : merchant belum diizinkan memakai metode ini di Sandbox.');
  }
  console.log('');
}

await uji('QRIS', { payment_type: 'qris', qris: { acquirer: 'gopay' } });
await uji('VA-BCA', { payment_type: 'bank_transfer', bank_transfer: { bank: 'bca' } });

console.log(gagal === 0 ? 'SEMUA UJI MIDTRANS BERHASIL.' : `${gagal} uji Midtrans gagal.`);
process.exitCode = gagal === 0 ? 0 : 1;
