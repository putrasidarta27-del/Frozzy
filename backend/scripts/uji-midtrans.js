// backend/scripts/uji-midtrans.js
// Uji alur pembayaran Midtrans Sandbox (VA BCA/Mandiri/Permata, QRIS qr_string & actions URL,
// webhook settlement/pending/expire/cancel/deny, idempotensi stok, signature, dan pembayaran Tunai).
//
// Jalankan: node backend/scripts/uji-midtrans.js

import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'uji-midtrans-secret-frozzy-12345';
process.env.MIDTRANS_IS_PRODUCTION = 'false';
process.env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-uji-sandbox-key-only';
process.env.MIDTRANS_CLIENT_KEY = 'SB-Mid-client-uji-sandbox-key-only';

let lulus = 0;
let gagal = 0;
function cek(nama, kondisi, detail = '') {
  if (kondisi) {
    lulus += 1;
    console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`);
  } else {
    gagal += 1;
    console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`);
  }
}

// ------------------------------------------------------------------
// Mock database in-memory
// ------------------------------------------------------------------
const produkTable = [
  { id_produk: 1, barcode: 'SKU-1', nama_produk: 'Nugget Kanzler Crispy 500g', harga_jual: 42000, stok_terakhir: 20, image_url: null, id_lokasi: 1 },
  { id_produk: 2, barcode: 'SKU-2', nama_produk: 'Sosis Sapi Premium Extra Panjang Sekali 500g Kemasan Ekonomis', harga_jual: 48000, stok_terakhir: 15, image_url: null, id_lokasi: 1 },
];
const transaksiTable = [];
const detailTable = [];
const riwayatStokTable = [];
let nextTrxId = 1;
let nextDetailId = 1;

const { pool } = await import('../db.js');

async function jalankanSql(sql, params = []) {
  const s = sql.replace(/\s+/g, ' ').trim();

  if (s.startsWith('SELECT id_produk,nama_produk,harga_jual,stok_terakhir FROM produk WHERE id_produk IN (?)')) {
    const ids = params[0];
    return [produkTable.filter((p) => ids.includes(p.id_produk)).map((p) => ({ ...p }))];
  }
  if (s.startsWith('SELECT id_produk, nama_produk, harga_jual, stok_terakhir FROM produk WHERE id_produk IN (?)')) {
    const ids = params[0];
    return [produkTable.filter((p) => ids.includes(p.id_produk)).map((p) => ({ ...p }))];
  }
  if (s.startsWith('SELECT nama_produk, stok_terakhir FROM produk WHERE id_produk=?')) {
    const p = produkTable.find((x) => x.id_produk === params[0]);
    return [p ? [{ ...p }] : []];
  }
  if (s.startsWith('INSERT INTO transaksi')) {
    const isMidtrans = s.includes('order_id_midtrans');
    const row = isMidtrans
      ? {
          id_transaksi: nextTrxId++,
          id_user: Number(params[0]),
          nama_pembeli: params[1],
          tgl_transaksi: new Date(),
          total_transaksi: params[2],
          kanal_penjualan: params[3],
          kanal: params[4],
          metode_transaksi: params[5],
          order_id_midtrans: params[6],
          status_pembayaran: params[7],
          midtrans_payment_type: params[8],
          midtrans_bank: params[9],
          midtrans_va_number: null,
          midtrans_qr_string: null,
          midtrans_expiry_time: null,
        }
      : {
          id_transaksi: nextTrxId++,
          id_user: Number(params[0]),
          nama_pembeli: params[1],
          tgl_transaksi: new Date(),
          total_transaksi: params[2],
          kanal_penjualan: params[3],
          kanal: params[4],
          metode_transaksi: params[5],
          order_id_midtrans: null,
          status_pembayaran: 'Lunas',
          midtrans_payment_type: null,
          midtrans_bank: null,
          midtrans_va_number: null,
          midtrans_qr_string: null,
          midtrans_expiry_time: null,
        };
    transaksiTable.push(row);
    return [{ insertId: row.id_transaksi }];
  }
  if (s.startsWith('INSERT INTO detail_transaksi')) {
    const row = {
      id_detail: nextDetailId++,
      id_transaksi: params[0],
      id_produk: params[1],
      jumlah_transaksi: params[2],
      harga_satuan: params[3],
      subtotal: params[4],
    };
    detailTable.push(row);
    return [{ insertId: row.id_detail }];
  }
  if (s.startsWith("UPDATE transaksi SET status_pembayaran='Gagal'")) {
    const t = transaksiTable.find((x) => x.id_transaksi === params[0]);
    if (t) t.status_pembayaran = 'Gagal';
    return [{ affectedRows: t ? 1 : 0 }];
  }
  if (s.startsWith('UPDATE transaksi SET midtrans_va_number=?,midtrans_qr_string=?,midtrans_expiry_time=?')) {
    const t = transaksiTable.find((x) => x.id_transaksi === params[3]);
    if (t) {
      t.midtrans_va_number = params[0];
      t.midtrans_qr_string = params[1];
      t.midtrans_expiry_time = params[2];
    }
    return [{ affectedRows: t ? 1 : 0 }];
  }
  if (s.startsWith('SELECT * FROM transaksi WHERE order_id_midtrans=?')) {
    const t = transaksiTable.find((x) => x.order_id_midtrans === params[0]);
    return [t ? [{ ...t }] : []];
  }
  if (s.startsWith('SELECT * FROM detail_transaksi WHERE id_transaksi=?')) {
    return [detailTable.filter((d) => d.id_transaksi === params[0]).map((d) => ({ ...d }))];
  }
  if (s.startsWith('UPDATE produk SET stok_terakhir=stok_terakhir-?') || s.startsWith('UPDATE produk SET stok_terakhir = stok_terakhir - ?')) {
    const p = produkTable.find((x) => x.id_produk === params[1]);
    if (p) p.stok_terakhir -= params[0];
    return [{ affectedRows: p ? 1 : 0 }];
  }
  if (s.startsWith('INSERT INTO riwayat_stok')) {
    riwayatStokTable.push({ id_produk: params[0], jumlah_stok: params[1], arah: params[2], keterangan: params[3] });
    return [{ insertId: riwayatStokTable.length }];
  }
  if (s.startsWith('UPDATE transaksi SET status_pembayaran=? WHERE id_transaksi=?')) {
    const t = transaksiTable.find((x) => x.id_transaksi === params[1]);
    if (t) t.status_pembayaran = params[0];
    return [{ affectedRows: t ? 1 : 0 }];
  }
  if (s.startsWith('SELECT id_user, status_pembayaran')) {
    const t = transaksiTable.find((x) => x.order_id_midtrans === params[0]);
    return [t ? [{ ...t }] : []];
  }
  if (s.startsWith('SELECT status_pembayaran FROM transaksi WHERE order_id_midtrans=?')) {
    const t = transaksiTable.find((x) => x.order_id_midtrans === params[0]);
    return [t ? [{ status_pembayaran: t.status_pembayaran }] : []];
  }
  if (s.startsWith('SELECT t.id_transaksi')) {
    const t = transaksiTable.find((x) => x.id_transaksi === params[0]);
    return [t ? [{ ...t, kasir: 'Kasir Uji', jumlah_item: 1 }] : []];
  }
  if (s.startsWith('SELECT d.id_produk')) {
    const rows = detailTable
      .filter((d) => d.id_transaksi === params[0])
      .map((d) => {
        const p = produkTable.find((x) => x.id_produk === d.id_produk);
        return {
          id_produk: d.id_produk,
          barcode: p.barcode,
          nama_produk: p.nama_produk,
          jumlah: d.jumlah_transaksi,
          harga_satuan: d.harga_satuan,
          subtotal: d.subtotal,
          image_url: null,
          kode_lokasi: 'FZ-A01-R01',
          lokasi: 'Freezer A',
          nama_freezer: 'A01',
          kode_rak: 'R01',
        };
      });
    return [rows];
  }
  throw new Error(`SQL tidak dikenali di mock: ${s}`);
}

pool.query = jalankanSql;
pool.getConnection = async () => ({
  query: jalankanSql,
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const { coreApi, MIDTRANS_CONFIG, CORE_API_URL, ringkasErrorMidtrans } = await import('../services/midtransService.js');
const { default: midtransRouter } = await import('../routes/midtrans.js');
const { default: transaksiRouter } = await import('../routes/transaksi.js');
const { default: app } = await import('../app.js');

const tokenKasir = jwt.sign(
  { email: 'kasir@frozzy.id', nama: 'Kasir Uji', role: 'Pegawai' },
  process.env.JWT_SECRET,
  { subject: '5', expiresIn: '1h', issuer: 'frozzy-mobile-api', audience: 'frozzy-mobile-app', algorithm: 'HS256' }
);

function panggilApp(method, url, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.url = url;
    req.originalUrl = url;
    req.method = method;
    req.body = body || {};
    req.headers = {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    req.ip = '127.0.0.1';

    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res._chunks = [];
    res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
    res.getHeader = (k) => res.headers[k.toLowerCase()];
    res.removeHeader = (k) => { delete res.headers[k.toLowerCase()]; };
    res.writeHead = (code, hdrs) => {
      res.statusCode = code;
      if (hdrs) Object.entries(hdrs).forEach(([k, v]) => res.setHeader(k, v));
      return res;
    };
    res.write = (chunk) => {
      res._chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) res.write(chunk);
      const text = Buffer.concat(res._chunks).toString('utf8');
      try {
        resolve({ status: res.statusCode, data: text ? JSON.parse(text) : null });
      } catch (e) {
        reject(e);
      }
      res.emit('finish');
    };

    app(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

function buatSignature(orderId, statusCode, grossAmount) {
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${MIDTRANS_CONFIG.serverKey}`)
    .digest('hex');
}

// Pastikan middleware app sudah terpasang untuk pengujian
void midtransRouter;
void transaksiRouter;

// ------------------------------------------------------------------
// Jalankan skenario pengujian
// ------------------------------------------------------------------
console.log('\n[1] Konfigurasi Sandbox & Diagnosa');
cek('mode default Sandbox & endpoint sandbox', !MIDTRANS_CONFIG.isProduction && CORE_API_URL === 'https://api.sandbox.midtrans.com/v2');
const diag = await panggilApp('GET', '/api/midtrans/diagnosa', { token: tokenKasir });
cek('endpoint /api/midtrans/diagnosa -> 200 & SANDBOX', diag.status === 200 && diag.data.mode === 'SANDBOX' && diag.data.masalah.length === 0);

const e401 = { httpStatusCode: 401, ApiResponse: { status_code: '401', status_message: 'Access denied' } };
cek('ringkasErrorMidtrans membaca httpStatusCode=401', ringkasErrorMidtrans(e401).httpStatus === 401);

console.log('\n[2] Virtual Account (BCA, Mandiri echannel, Permata)');
let payloadDikirim = null;
coreApi.charge = async (payload) => {
  payloadDikirim = payload;
  if (payload.payment_type === 'bank_transfer') {
    return {
      payment_type: 'bank_transfer',
      va_numbers: [{ bank: payload.bank_transfer.bank, va_number: '12345000999' }],
      expiry_time: '2026-12-09 19:00:00',
    };
  }
  if (payload.payment_type === 'echannel') {
    return {
      payment_type: 'echannel',
      biller_code: '70012',
      bill_key: '9988776655',
      expiry_time: '2026-12-09 19:00:00',
    };
  }
  if (payload.payment_type === 'permata') {
    return {
      payment_type: 'permata',
      permata_va_number: '85280001122',
      expiry_time: '2026-12-09 19:00:00',
    };
  }
  throw new Error(`Unexpected charge: ${payload.payment_type}`);
};

const stokAwalP1 = produkTable[0].stok_terakhir;
const rBca = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'Transfer', bank: 'bca', kanal: 'Online', items: [{ id_produk: 1, jumlah: 2 }, { id_produk: 2, jumlah: 1 }] },
});
cek('BCA VA berhasil dibuat (201), status Pending', rBca.status === 201 && rBca.data.status_pembayaran === 'Pending');
cek('BCA VA mengembalikan bank & va_number & expiry_time', rBca.data.bank === 'bca' && rBca.data.va_number === '12345000999' && Boolean(rBca.data.expiry_time));
cek('nama item dipotong maksimal 50 karakter untuk Midtrans', payloadDikirim.item_details.every((i) => i.name.length <= 50));
cek('stok TIDAK berkurang saat status masih Pending', produkTable[0].stok_terakhir === stokAwalP1);

const rMandiri = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'Transfer', bank: 'mandiri', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('Mandiri memakai payment_type=echannel', payloadDikirim.payment_type === 'echannel');
cek('Mandiri mengembalikan bank=mandiri, biller_code, dan va_number(bill_key)', rMandiri.status === 201 && rMandiri.data.bank === 'mandiri' && rMandiri.data.biller_code === '70012' && rMandiri.data.va_number === '9988776655');

const rPermata = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'Transfer', bank: 'permata', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('Permata memakai payment_type=permata', payloadDikirim.payment_type === 'permata');
cek('Permata mengembalikan bank=permata dan va_number(permata_va_number)', rPermata.status === 201 && rPermata.data.bank === 'permata' && rPermata.data.va_number === '85280001122');

console.log('\n[3] QRIS (qr_string dan fallback actions generate-qr-code)');
coreApi.charge = async () => ({
  payment_type: 'qris',
  qr_string: '00020101021226680016ID.CO.GOPAY.WWW',
  actions: [{ name: 'generate-qr-code', method: 'GET', url: 'https://api.sandbox.midtrans.com/v2/qris/qr1/qr-code' }],
  expiry_time: '2026-12-09 18:30:00',
});
const rQrisStr = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'QRIS', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('QRIS mengembalikan qr_string & qr_url & Pending', rQrisStr.status === 201 && rQrisStr.data.qr_string.startsWith('000201') && Boolean(rQrisStr.data.qr_url) && rQrisStr.data.status_pembayaran === 'Pending');

coreApi.charge = async () => ({
  payment_type: 'qris',
  actions: [{ name: 'generate-qr-code', method: 'GET', url: 'https://api.sandbox.midtrans.com/v2/qris/qr2/qr-code' }],
  expiry_time: '2026-12-09 18:35:00',
});
const rQrisUrlOnly = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'QRIS', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('QRIS tanpa qr_string tetap mengembalikan qr_url dari actions', rQrisUrlOnly.status === 201 && rQrisUrlOnly.data.qr_string === null && rQrisUrlOnly.data.qr_url.includes('/qr-code'));

coreApi.charge = async () => ({ payment_type: 'qris', expiry_time: '2026-12-09 18:40:00' });
const rQrisKosong = await panggilApp('POST', '/api/midtrans/create', {
  token: tokenKasir,
  body: { metode: 'QRIS', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('QRIS tanpa qr_string & qr_url ditangani aman tanpa crash', rQrisKosong.status === 201 && rQrisKosong.data.qr_string === null && rQrisKosong.data.qr_url === null);

console.log('\n[4] Webhook Signature, Status Pending/Expire/Cancel/Deny/Settlement, dan Idempotensi Stok');
const orderBca = rBca.data.order_id;
const grossBca = `${rBca.data.total}.00`;

const rBadSig = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderBca, status_code: '200', gross_amount: grossBca, signature_key: 'salah', transaction_status: 'settlement' },
});
cek('signature tidak valid ditolak (403)', rBadSig.status === 403);

const rPending = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderBca, status_code: '201', gross_amount: grossBca, signature_key: buatSignature(orderBca, '201', grossBca), transaction_status: 'pending' },
});
cek('notifikasi pending menjaga status Pending & stok utuh', rPending.status === 200 && rPending.data.status === 'Pending' && produkTable[0].stok_terakhir === stokAwalP1);

const stokSebelumSettle = produkTable[0].stok_terakhir;
const rSettle1 = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderBca, status_code: '200', gross_amount: grossBca, signature_key: buatSignature(orderBca, '200', grossBca), transaction_status: 'settlement', fraud_status: 'accept' },
});
cek('settlement mengubah status ke Lunas dan mengurangi stok 1x', rSettle1.status === 200 && rSettle1.data.status === 'Lunas' && produkTable[0].stok_terakhir === stokSebelumSettle - 2);
cek('riwayat_stok mencatat jumlah positif dengan arah=keluar', riwayatStokTable.some((r) => r.jumlah_stok === 2 && r.arah === 'keluar'));

const rSettleDup = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderBca, status_code: '200', gross_amount: grossBca, signature_key: buatSignature(orderBca, '200', grossBca), transaction_status: 'settlement', fraud_status: 'accept' },
});
cek('webhook settlement duplikat TIDAK mengurangi stok lagi', rSettleDup.status === 200 && produkTable[0].stok_terakhir === stokSebelumSettle - 2);

const orderPermata = rPermata.data.order_id;
const grossPermata = `${rPermata.data.total}.00`;
const rExpire = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderPermata, status_code: '202', gross_amount: grossPermata, signature_key: buatSignature(orderPermata, '202', grossPermata), transaction_status: 'expire' },
});
cek('notifikasi expire mengubah status ke Expired tanpa kurangi stok', rExpire.status === 200 && rExpire.data.status === 'Expired' && produkTable[0].stok_terakhir === stokSebelumSettle - 2);

const orderQris = rQrisStr.data.order_id;
const grossQris = `${rQrisStr.data.total}.00`;
const rCancel = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderQris, status_code: '202', gross_amount: grossQris, signature_key: buatSignature(orderQris, '202', grossQris), transaction_status: 'cancel' },
});
cek('notifikasi cancel mengubah status ke Batal', rCancel.status === 200 && rCancel.data.status === 'Batal');

const orderQris2 = rQrisUrlOnly.data.order_id;
const grossQris2 = `${rQrisUrlOnly.data.total}.00`;
const rDeny = await panggilApp('POST', '/api/midtrans/notification', {
  body: { order_id: orderQris2, status_code: '202', gross_amount: grossQris2, signature_key: buatSignature(orderQris2, '202', grossQris2), transaction_status: 'deny' },
});
cek('notifikasi deny mengubah status ke Gagal', rDeny.status === 200 && rDeny.data.status === 'Gagal');

console.log('\n[5] Pembayaran Tunai tetap berfungsi normal');
const stokSebelumTunai = produkTable[0].stok_terakhir;
const rTunai = await panggilApp('POST', '/transaksi', {
  token: tokenKasir,
  body: { metode: 'Tunai', kanal: 'Toko', items: [{ id_produk: 1, jumlah: 1 }] },
});
cek('POST /transaksi Tunai berhasil (201) dan mengurangi stok', rTunai.status === 201 && produkTable[0].stok_terakhir === stokSebelumTunai - 1);

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
