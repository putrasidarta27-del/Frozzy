import midtransClient from 'midtrans-client';
import crypto from 'crypto';
import 'dotenv/config';

// Semua nilai dibaca dan di-trim di satu tempat, supaya tidak ada spasi/kutip nyasar
// yang membuat header Authorization Midtrans ditolak (HTTP 401).
export const MIDTRANS_CONFIG = {
  isProduction: String(process.env.MIDTRANS_IS_PRODUCTION ?? 'false').trim().toLowerCase() === 'true',
  serverKey: String(process.env.MIDTRANS_SERVER_KEY ?? '').trim(),
  clientKey: String(process.env.MIDTRANS_CLIENT_KEY ?? '').trim(),
};

export const CORE_API_URL = MIDTRANS_CONFIG.isProduction
  ? 'https://api.midtrans.com/v2'
  : 'https://api.sandbox.midtrans.com/v2';

// Deteksi salah pasang key: Sandbox butuh "SB-Mid-server-...", Production butuh "Mid-server-...".
export function periksaKredensial() {
  const { serverKey, isProduction } = MIDTRANS_CONFIG;
  const masalah = [];
  if (!serverKey) masalah.push('MIDTRANS_SERVER_KEY kosong');
  if (serverKey && isProduction && serverKey.startsWith('SB-Mid-server')) {
    masalah.push('MIDTRANS_IS_PRODUCTION=true tetapi Server Key yang dipakai adalah key SANDBOX (SB-Mid-server-...)');
  }
  if (serverKey && !isProduction && !serverKey.startsWith('SB-Mid-server')) {
    masalah.push('MIDTRANS_IS_PRODUCTION=false (Sandbox) tetapi Server Key bukan key Sandbox (harus berawalan SB-Mid-server-)');
  }
  return masalah;
}

if (!MIDTRANS_CONFIG.serverKey) {
  console.warn('[MIDTRANS] MIDTRANS_SERVER_KEY kosong. Pembayaran QRIS/VA akan gagal.');
}
for (const m of periksaKredensial()) console.warn(`[MIDTRANS] ${m}`);
console.log(
  `[MIDTRANS] mode=${MIDTRANS_CONFIG.isProduction ? 'PRODUCTION' : 'SANDBOX'} endpoint=${CORE_API_URL} ` +
  `serverKey=${MIDTRANS_CONFIG.serverKey ? `tersedia(${MIDTRANS_CONFIG.serverKey.length} karakter)` : 'kosong'}`
);

export const snap = new midtransClient.Snap(MIDTRANS_CONFIG);
export const coreApi = new midtransClient.CoreApi(MIDTRANS_CONFIG);

// Ringkasan error Midtrans yang aman dicatat: tanpa key dan tanpa header Authorization.
export function ringkasErrorMidtrans(e) {
  return {
    httpStatus: e?.httpStatusCode ?? e?.httpCode ?? e?.ApiResponse?.status_code ?? null,
    statusMessage: e?.ApiResponse?.status_message || e?.ApiResponse?.error_messages?.join(', ') || e?.message || 'unknown',
  };
}

export function validSignature(orderId, statusCode, grossAmount, signatureKey) {
  if (!MIDTRANS_CONFIG.serverKey || !signatureKey) return false;
  const expected = crypto.createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${MIDTRANS_CONFIG.serverKey}`)
    .digest('hex');
  const received = Buffer.from(String(signatureKey || ''));
  const expectedBuffer = Buffer.from(expected);
  return received.length === expectedBuffer.length && crypto.timingSafeEqual(expectedBuffer, received);
}
