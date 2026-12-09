import express from 'express';
import { pool } from '../db.js';
import { wajibLogin } from '../middleware/auth.js';
import { snap, coreApi, validSignature, MIDTRANS_CONFIG, CORE_API_URL, ringkasErrorMidtrans, periksaKredensial } from '../services/midtransService.js';

const router = express.Router();
const KANAL_TOKO = 1;
const angka = (v) => /^\d+$/.test(String(v ?? '')) ? Number(v) : null;
const lunas = (s, fraud) => s === 'settlement' || (s === 'capture' && fraud === 'accept');
const mapStatus = (s, fraud, old = 'Pending') => lunas(s, fraud) ? 'Lunas' : ({ pending: 'Pending', expire: 'Expired', cancel: 'Batal', deny: 'Gagal' }[s] || old);

function paymentDetails(paymentType, bank) {
  if (paymentType === 'QRIS') return { payment_type: 'qris', qris: { acquirer: 'gopay' } };
  if (paymentType === 'Transfer') return { payment_type: 'bank_transfer', bank_transfer: { bank: String(bank || '').toLowerCase() } };
  return null;
}

async function createPayment(orderId, total, products, quantities, paymentType, bank) {
  const base = {
    transaction_details: { order_id: orderId, gross_amount: total },
    item_details: products.map(p => ({ id: String(p.id_produk), price: p.harga_jual, quantity: quantities.get(p.id_produk), name: p.nama_produk })),
  };
  const muat = paymentType === 'Midtrans';
  console.log(`[MIDTRANS] ${paymentType} order=${orderId} total=${total} endpoint=${CORE_API_URL} mode=${MIDTRANS_CONFIG.isProduction ? 'PRODUCTION' : 'SANDBOX'}`);
  try {
    if (muat) return await snap.createTransaction(base);
    return await coreApi.charge({ ...base, ...paymentDetails(paymentType, bank) });
  } catch (e) {
    const r = ringkasErrorMidtrans(e);
    console.error(`[MIDTRANS] GAGAL ${paymentType} order=${orderId} http=${r.httpStatus} pesan=${r.statusMessage}`);
    throw e;
  }
}

function paymentInfo(paymentType, result) {
  const va = result.va_numbers?.[0];
  return {
    payment_type: result.payment_type || paymentType,
    bank: va?.bank || result.bank || null,
    va_number: va?.va_number || null,
    qr_string: result.qr_string || null,
    expiry_time: result.expiry_time || null,
    snap_token: result.token || null,
    redirect_url: result.redirect_url || null,
  };
}

router.post('/create', wajibLogin, async (req, res, next) => {
  const paymentType = String(req.body.metode || 'Midtrans');
  if (!['QRIS', 'Transfer', 'Midtrans'].includes(paymentType)) return res.status(400).json({ pesan: 'Metode digital tidak valid' });
  const items = req.body.items;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ pesan: 'Keranjang kosong' });
  const quantities = new Map();
  for (const item of items) {
    const id = angka(item?.id_produk), qty = angka(item?.jumlah);
    if (!id || !qty) return res.status(400).json({ pesan: 'Item tidak valid' });
    quantities.set(id, (quantities.get(id) || 0) + qty);
  }
  const bank = paymentType === 'Transfer' ? String(req.body.bank || '').toLowerCase() : null;
  if (paymentType === 'Transfer' && !['bca', 'bni', 'bri', 'mandiri', 'permata'].includes(bank)) return res.status(400).json({ pesan: 'Bank VA tidak didukung' });
  const namaPembeliMentah = req.body.nama_pembeli ?? req.body.namaPembeli;
  const namaPembeli = typeof namaPembeliMentah === 'string' ? namaPembeliMentah.trim().slice(0, 100) || null : null;
  const conn = await pool.getConnection(); let committed = false; let idTransaksi;
  try {
    await conn.beginTransaction();
    const ids = [...quantities.keys()];
    const [products] = await conn.query('SELECT id_produk,nama_produk,harga_jual,stok_terakhir FROM produk WHERE id_produk IN (?) FOR UPDATE', [ids]);
    if (products.length !== ids.length) throw Object.assign(new Error('Produk tidak ditemukan'), { status: 404 });
    const total = products.reduce((sum, p) => {
      if (p.stok_terakhir < quantities.get(p.id_produk)) throw Object.assign(new Error(`Stok "${p.nama_produk}" tidak cukup`), { status: 409 });
      return sum + p.harga_jual * quantities.get(p.id_produk);
    }, 0);
    const orderId = `FROZZY-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const [result] = await conn.query('INSERT INTO transaksi (id_user,nama_pembeli,total_transaksi,kanal_penjualan,kanal,metode_transaksi,order_id_midtrans,status_pembayaran,midtrans_payment_type,midtrans_bank) VALUES (?,?,?,?,?,?,?,?,?,?)', [req.user.sub,namaPembeli,total,KANAL_TOKO,'Toko',paymentType,orderId,'Pending',paymentType,bank]);
    idTransaksi = result.insertId;
    for (const p of products) await conn.query('INSERT INTO detail_transaksi (id_transaksi,id_produk,jumlah_transaksi,harga_satuan,subtotal) VALUES (?,?,?,?,?)', [idTransaksi,p.id_produk,quantities.get(p.id_produk),p.harga_jual,p.harga_jual * quantities.get(p.id_produk)]);
    await conn.commit(); committed = true;
    let payment;
    try { payment = await createPayment(orderId, total, products, quantities, paymentType, bank); }
    catch (e) {
      await pool.query("UPDATE transaksi SET status_pembayaran='Gagal' WHERE id_transaksi=?", [idTransaksi]);
      const r = ringkasErrorMidtrans(e);
      let pesan = `Gagal membuat pembayaran ${paymentType}: ${r.statusMessage}`;
      if (String(r.httpStatus) === '401') {
        pesan += '. Server Key Midtrans ditolak (Unauthorized). Pastikan MIDTRANS_SERVER_KEY adalah key SANDBOX yang berawalan "SB-Mid-server-" dan MIDTRANS_IS_PRODUCTION=false.';
      } else if (String(r.httpStatus) === '406') {
        pesan += '. Metode pembayaran ini belum diaktifkan di Dashboard Midtrans (Settings > Payment Channels).';
      }
      throw Object.assign(new Error(pesan), { status: r.httpStatus === '401' || r.httpStatus === '403' ? 502 : 422 });
    }
    const info = paymentInfo(paymentType, payment);
    await pool.query('UPDATE transaksi SET midtrans_va_number=?,midtrans_qr_string=?,midtrans_expiry_time=? WHERE id_transaksi=?', [info.va_number, info.qr_string, info.expiry_time ? new Date(info.expiry_time) : null, idTransaksi]);
    res.status(201).json({ id_transaksi: idTransaksi, order_id: orderId, total, ...info });
  } catch (e) { if (!committed) await conn.rollback(); next(e); } finally { conn.release(); }
});

// Dipakai webhook dan endpoint status agar perubahan DB selalu lewat jalur yang sama.
export async function terapkanStatusMidtrans(n) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM transaksi WHERE order_id_midtrans=? FOR UPDATE', [n.order_id]);
    if (!rows[0]) { await conn.rollback(); return { http: 404, body: { pesan: 'Order tidak ditemukan' } }; }
    const trx = rows[0];
    if (Number(n.gross_amount) !== Number(trx.total_transaksi)) { await conn.rollback(); return { http: 400, body: { pesan: 'Nominal tidak sesuai' } }; }
    const status = mapStatus(n.transaction_status, n.fraud_status, trx.status_pembayaran);
    if (trx.status_pembayaran === 'Lunas' || trx.status_pembayaran === status) { await conn.commit(); return { http: 200, body: { ok: true, status } }; }
    if (status === 'Lunas') {
      const [details] = await conn.query('SELECT * FROM detail_transaksi WHERE id_transaksi=?', [trx.id_transaksi]);
      for (const d of details) {
        const [updated] = await conn.query('UPDATE produk SET stok_terakhir=stok_terakhir-? WHERE id_produk=? AND stok_terakhir>=?', [d.jumlah_transaksi,d.id_produk,d.jumlah_transaksi]);
        if (updated.affectedRows !== 1) throw Object.assign(new Error('Stok tidak cukup saat pembayaran terkonfirmasi'), { status: 409 });
        await conn.query('INSERT INTO riwayat_stok (id_produk,jumlah_stok,arah,keterangan_stok) VALUES (?,?,?,?)', [d.id_produk,-d.jumlah_transaksi,'keluar',`Penjualan Midtrans #${trx.id_transaksi}`]);
      }
    }
    await conn.query('UPDATE transaksi SET status_pembayaran=? WHERE id_transaksi=?', [status,trx.id_transaksi]);
    await conn.commit(); return { http: 200, body: { ok: true, status } };
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

router.post('/notification', async (req, res, next) => {
  const n = req.body;
  if (!validSignature(n.order_id, n.status_code, n.gross_amount, n.signature_key)) return res.status(403).json({ pesan: 'Signature tidak valid' });
  try { const hasil = await terapkanStatusMidtrans(n); res.status(hasil.http).json(hasil.body); } catch (e) { next(e); }
});

router.get('/diagnosa', wajibLogin, (req, res) => {
  res.json({
    mode: MIDTRANS_CONFIG.isProduction ? 'PRODUCTION' : 'SANDBOX',
    endpoint: CORE_API_URL,
    serverKeyTersedia: Boolean(MIDTRANS_CONFIG.serverKey),
    serverKeyPrefixSandbox: MIDTRANS_CONFIG.serverKey.startsWith('SB-Mid-server'),
    masalah: periksaKredensial(),
  });
});

// Frontend hanya boleh MEMBACA status. Perubahan status tetap dari webhook Midtrans.
router.get('/status/:orderId', wajibLogin, async (req,res,next) => {
  try {
    const orderId = String(req.params.orderId);
    const [rows] = await pool.query('SELECT id_user, status_pembayaran, midtrans_payment_type, midtrans_bank, midtrans_va_number, midtrans_qr_string, midtrans_expiry_time, total_transaksi FROM transaksi WHERE order_id_midtrans=?', [orderId]);
    const trx = rows[0];
    if (!trx) return res.status(404).json({ pesan: 'Transaksi tidak ditemukan' });
    if (req.user.role !== 'Pemilik' && Number(trx.id_user) !== Number(req.user.sub)) return res.status(404).json({ pesan: 'Transaksi tidak ditemukan' });
    const status = await coreApi.transaction.status(orderId);
    if (status.transaction_status) await terapkanStatusMidtrans({ ...status, order_id: orderId, gross_amount: status.gross_amount });
    const [baru] = await pool.query('SELECT status_pembayaran FROM transaksi WHERE order_id_midtrans=?', [orderId]);
    res.json({ ...status, status_pembayaran: baru[0].status_pembayaran, payment: trx });
  } catch(e) { next(e); }
});
export default router;
