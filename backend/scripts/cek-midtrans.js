// Diagnosa kredensial Midtrans tanpa membocorkan nilai key.
// Jalankan: node scripts/cek-midtrans.js
import 'dotenv/config';

const key = process.env.MIDTRANS_SERVER_KEY ?? '';
const client = process.env.MIDTRANS_CLIENT_KEY ?? '';
const prod = process.env.MIDTRANS_IS_PRODUCTION;

const info = (label, value) => {
  const v = value ?? '';
  const trimmed = v.trim();
  const masked = trimmed ? `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}` : '(kosong)';
  console.log(`${label}: len=${v.length} trimmedLen=${trimmed.length} adaSpasi=${v !== trimmed} adaKutip=${/["']/.test(v)} prefix=${masked}`);
};

info('SERVER_KEY', key);
info('CLIENT_KEY', client);
console.log(`IS_PRODUCTION mentah = ${JSON.stringify(prod)}`);
console.log(`Mode efektif = ${String(prod).trim().toLowerCase() === 'true' ? 'PRODUCTION' : 'SANDBOX'}`);
console.log(`SERVER_KEY berawalan SB-Mid-server = ${key.trim().startsWith('SB-Mid-server')}`);
console.log(`SERVER_KEY berawalan Mid-server = ${key.trim().startsWith('Mid-server')}`);
console.log(`SERVER_KEY berawalan SB-Mid-client = ${key.trim().startsWith('SB-Mid-client')}`);
console.log(`CLIENT_KEY berawalan SB-Mid-client = ${client.trim().startsWith('SB-Mid-client')}`);
