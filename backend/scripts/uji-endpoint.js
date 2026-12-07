// Uji end-to-end endpoint backend Frozzy (butuh server berjalan di PORT/.env).
// Hanya ringkasan aman yang dicetak (tanpa token, tanpa QR/VA penuh).
// Jalankan: node scripts/uji-endpoint.js
import 'dotenv/config';

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}`;
const email = `diag.${Date.now()}@frozzy.test`;
const password = 'Diagnosa123!x';

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const reg = await call('/auth/register', { method: 'POST', body: { nama: 'Diagnosa Endpoint', email, password } });
console.log(`register: HTTP ${reg.status}`);
const login = await call('/auth/login', { method: 'POST', body: { email, password } });
console.log(`login: HTTP ${login.status} role=${login.data?.user?.role}`);
const token = login.data?.token;
if (!token) { console.error('Tidak mendapat token:', login.data); process.exit(1); }

const produk = await call('/produk', { token });
const p = Array.isArray(produk.data) ? produk.data[0] : null;
if (!p) { console.error('Tidak ada produk untuk diuji'); process.exit(1); }
console.log(`produk uji: id=${p.id_produk} stok=${p.stok_terakhir} harga=${p.harga_jual}`);
const items = [{ id_produk: p.id_produk, jumlah: 1 }];

const qris = await call('/api/midtrans/create', { method: 'POST', token, body: { metode: 'QRIS', items } });
console.log(`\nQRIS  : HTTP ${qris.status}`);
if (qris.status < 300) {
  const d = qris.data;
  console.log(`  id_transaksi=${d.id_transaksi} order_id=${d.order_id} total=${d.total}`);
  console.log(`  payment_type=${d.payment_type} qr_string=${d.qr_string ? `ada (${d.qr_string.length} karakter)` : 'TIDAK ADA'} expiry=${d.expiry_time}`);
  console.log(`  snap/redirect=${d.snap_token ? 'ada' : 'tidak ada'} (memang tidak dipakai untuk QRIS)`);
} else console.log('  pesan:', qris.data?.pesan);

const va = await call('/api/midtrans/create', { method: 'POST', token, body: { metode: 'Transfer', bank: 'bca', items } });
console.log(`\nVA BCA: HTTP ${va.status}`);
if (va.status < 300) {
  const d = va.data;
  console.log(`  id_transaksi=${d.id_transaksi} order_id=${d.order_id} total=${d.total}`);
  console.log(`  payment_type=${d.payment_type} bank=${d.bank} va_number=${d.va_number ? `ada (${d.va_number.length} digit)` : 'TIDAK ADA'} expiry=${d.expiry_time}`);
} else console.log('  pesan:', va.data?.pesan);

if (qris.status < 300) {
  const st = await call(`/api/midtrans/status/${qris.data.order_id}`, { token });
  console.log(`\nstatus QRIS: HTTP ${st.status} transaction_status=${st.data?.transaction_status} status_pembayaran=${st.data?.status_pembayaran}`);
}
if (va.status < 300) {
  const st = await call(`/api/midtrans/status/${va.data.order_id}`, { token });
  console.log(`status VA  : HTTP ${st.status} transaction_status=${st.data?.transaction_status} status_pembayaran=${st.data?.status_pembayaran}`);
}

const after = await call('/produk', { token });
const p2 = after.data.find((x) => x.id_produk === p.id_produk);
console.log(`\nstok sebelum=${p.stok_terakhir} sesudah=${p2?.stok_terakhir} (harus sama karena masih Pending)`);

const tunai = await call('/transaksi', { method: 'POST', token, body: { metode: 'Tunai', items } });
console.log(`\nTUNAI: HTTP ${tunai.status} kode=${tunai.data?.kode} total=${tunai.data?.total_transaksi} status=${tunai.data?.status_pembayaran}`);
const after2 = await call('/produk', { token });
const p3 = after2.data.find((x) => x.id_produk === p.id_produk);
console.log(`stok setelah tunai=${p3?.stok_terakhir} (harus berkurang 1)`);
