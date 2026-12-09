import express from 'express';
import { pool } from '../db.js';
import { wajibLogin } from '../middleware/auth.js';
import { notifStok } from '../services/notifikasiService.js';
import {
  snap,
  coreApi,
  validSignature,
  MIDTRANS_CONFIG,
  CORE_API_URL,
  ringkasErrorMidtrans,
  periksaKredensial,
} from '../services/midtransService.js';

const router = express.Router();
const KANAL_VALID = { Toko: 1, Online: 0 };
const BANK_VALID = ['bca', 'bni', 'bri', 'mandiri', 'permata'];
const angka = (v) => (/^\d+$/.test(String(v ?? '')) ? Number(v) : null);
const lunas = (s, fraud) => s === 'settlement' || (s === 'capture' && (!fraud || fraud === 'accept'));
const mapStatus = (s, fraud, old = 'Pending') =>
  lunas(s, fraud)
    ? 'Lunas'
    : { pending: 'Pending', expire: 'Expired', cancel: 'Batal', deny: 'Gagal' }[s] || old;

function parseExpiryWib(expiryStr) {
  if (!expiryStr) return null;
  const s = String(expiryStr).trim();
  const isoWib = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(' ', 'T')}+07:00` : s;
  const d = new Date(isoWib);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function paymentDetails(paymentType, bank) {
  if (paymentType === 'QRIS') {
    return { payment_type: 'qris', qris: { acquirer: 'gopay' } };
  }
  if (paymentType === 'Transfer') {
    const b = String(bank || '').toLowerCase();
    if (b === 'mandiri') {
      return {
        payment_type: 'echannel',
        echannel: { bill_info1: 'Pembayaran:', bill_info2: 'Frozzy' },
      };
    }
    if (b === 'permata') {
      return { payment_type: 'permata' };
    }
    return { payment_type: 'bank_transfer', bank_transfer: { bank: b } };
  }
  return null;
}

export function paymentInfo(paymentType, result, fallbackBank = null) {
  const va = result?.va_numbers?.[0];
  const qrAction = Array.isArray(result?.actions)
    ? result.actions.find((a) => /generate-qr-code/i.test(String(a?.name || '')) && a?.url)
    : null;
  const vaNumber = va?.va_number || result?.permata_va_number || result?.bill_key || null;
  const billerCode = result?.biller_code || null;
  const bankNama =
    va?.bank ||
    result?.bank ||
    (result?.permata_va_number ? 'permata' : result?.bill_key ? 'mandiri' : fallbackBank || null);

  return {
    payment_type: result?.payment_type || paymentType,
    bank: bankNama,
    va_number: vaNumber,
    biller_code: billerCode,
    qr_string: result?.qr_string || null,
    qr_url: qrAction?.url || null,
    expiry_time: result?.expiry_time || null,
    snap_token: result?.token || null,
    redirect_url: result?.redirect_url || null,
  };
}

async function createPayment(orderId, total, products, quantities, paymentType, bank) {
  const base = {
    transaction_details: { order_id: orderId, gross_amount: total },
    item_details: products.map((p) => ({
      id: String(p.id_produk),
      price: p.harga_jual,
      quantity: quantities.get(p.id_produk),
      name: String(p.nama_produk || 'Produk').slice(0, 50),
    })),
  };
  const muat = paymentType === 'Midtrans';
  console.log(
    `[MIDTRANS] ${paymentType}${bank ? ` (${bank})` : ''} order=${orderId} total=${total} endpoint=${CORE_API_URL} mode=${MIDTRANS_CONFIG.isProduction ? 'PRODUCTION' : 'SANDBOX'}`
  );
  try {
    if (muat) return await snap.createTransaction(base);
    return await coreApi.charge({ ...base, ...paymentDetails(paymentType, bank) });
  } catch (e) {
    const r = ringkasErrorMidtrans(e);
    console.error(`[MIDTRANS] GAGAL ${paymentType} order=${orderId} http=${r.httpStatus} pesan=${r.statusMessage}`);
    throw e;
  }
}

router.post('/create', wajibLogin, async (req, res, next) => {
  const masalahKredensial = periksaKredensial();
  if (masalahKredensial.length > 0) {
    return res.status(500).json({
      pesan: `Konfigurasi Midtrans belum siap: ${masalahKredensial.join('; ')}. Periksa backend/.env.`,
    });
  }

  const paymentType = String(req.body.metode || 'Midtrans');
  if (!['QRIS', 'Transfer', 'Midtrans'].includes(paymentType)) {
    return res.status(400).json({ pesan: 'Metode digital tidak valid' });
  }

  const items = req.body.items;
  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ pesan: 'Keranjang kosong' });
  }

  const namaKanal = req.body.kanal === undefined ? 'Toko' : String(req.body.kanal).trim();
  if (!Object.prototype.hasOwnProperty.call(KANAL_VALID, namaKanal)) {
    return res.status(400).json({ pesan: 'Kanal penjualan harus Toko atau Online' });
  }
  const kanalAngka = KANAL_VALID[namaKanal];

  const quantities = new Map();
  for (const item of items) {
    const id = angka(item?.id_produk);
    const qty = angka(item?.jumlah);
    if (!id || !qty) return res.status(400).json({ pesan: 'Item tidak valid' });
    quantities.set(id, (quantities.get(id) || 0) + qty);
  }

  const bank = paymentType === 'Transfer' ? String(req.body.bank || '').toLowerCase() : null;
  if (paymentType === 'Transfer' && !BANK_VALID.includes(bank)) {
    return res.status(400).json({ pesan: 'Bank VA tidak didukung' });
  }

  const namaPembeliMentah = req.body.nama_pembeli ?? req.body.namaPembeli;
  const namaPembeli = typeof namaPembeliMentah === 'string' ? namaPembeliMentah.trim().slice(0, 100) || null : null;

  const conn = await pool.getConnection();
  let committed = false;
  let idTransaksi;
  try {
    await conn.beginTransaction();
    const ids = [...quantities.keys()];
    const [produk] = await conn.query(
      'SELECT id_produk,nama_produk,harga_jual,stok_terakhir FROM produk WHERE id_produk IN (?) FOR UPDATE',
      [ids]
    );
    if (produk.length !== ids.length) {
      throw Object.assign(new Error('Produk tidak ditemukan'), { status: 404 });
    }
    const total = produk.reduce((sum, p) => {
      if (p.stok_terakhir < quantities.get(p.id_produk)) {
        throw Object.assign(new Error(`Stok "${p.nama_produk}" tidak cukup`), { status: 409 });
      }
      return sum + p.harga_jual * quantities.get(p.id_produk);
    }, 0);

    const orderId = `FROZZY-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const [result] = await conn.query(
      'INSERT INTO transaksi (id_user,nama_pembeli,total_transaksi,kanal_penjualan,kanal,metode_transaksi,order_id_midtrans,status_pembayaran,midtrans_payment_type,midtrans_bank) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [req.user.sub, namaPembeli, total, kanalAngka, namaKanal, paymentType, orderId, 'Pending', paymentType, bank]
    );
    idTransaksi = result.insertId;
    for (const p of produk) {
      await conn.query(
        'INSERT INTO detail_transaksi (id_transaksi,id_produk,jumlah_transaksi,harga_satuan,subtotal) VALUES (?,?,?,?,?)',
        [idTransaksi, p.id_produk, quantities.get(p.id_produk), p.harga_jual, p.harga_jual * quantities.get(p.id_produk)]
      );
    }
    await conn.commit();
    committed = true;

    let payment;
    try {
      payment = await createPayment(orderId, total, produk, quantities, paymentType, bank);
    } catch (e) {
      await pool.query("UPDATE transaksi SET status_pembayaran='Gagal' WHERE id_transaksi=?", [idTransaksi]);
      const r = ringkasErrorMidtrans(e);
      let pesan = `Gagal membuat pembayaran ${paymentType}: ${r.statusMessage}`;
      if (String(r.httpStatus) === '401') {
        pesan += '. Server Key Midtrans ditolak (Unauthorized). Pastikan MIDTRANS_SERVER_KEY adalah key SANDBOX berawalan "SB-Mid-server-" dan MIDTRANS_IS_PRODUCTION=false.';
      } else if (String(r.httpStatus) === '406') {
        pesan += '. Metode pembayaran ini belum diaktifkan di Dashboard Midtrans Sandbox (Settings > Payment Channels).';
      }
      const httpErr =
        String(r.httpStatus) === '401' || String(r.httpStatus) === '403' || r.httpStatus === null ? 502 : 422;
      throw Object.assign(new Error(pesan), { status: httpErr });
    }

    const info = paymentInfo(paymentType, payment, bank);
    await pool.query(
      'UPDATE transaksi SET midtrans_va_number=?,midtrans_qr_string=?,midtrans_expiry_time=? WHERE id_transaksi=?',
      [info.va_number, info.qr_string, parseExpiryWib(info.expiry_time), idTransaksi]
    );
    // [DITAMBAHKAN] Kirim stokBerubah di response agar frontend bisa simpan data stok
    const stokBerubah = produk.map((p) => ({
      nama: p.nama_produk,
      jumlah: quantities.get(p.id_produk),
      sebelum: p.stok_terakhir,
      sesudah: p.stok_terakhir - quantities.get(p.id_produk),
    }));
    res.status(201).json({
      id_transaksi: idTransaksi,
      order_id: orderId,
      total,
      status_pembayaran: 'Pending',
      stokBerubah,
      ...info,
    });
  } catch (e) {
    if (!committed) await conn.rollback();
    next(e);
  } finally {
    conn.release();
  }
});

// Dipakai webhook dan endpoint status agar perubahan DB selalu lewat jalur yang sama.
export async function terapkanStatusMidtrans(n) {
  const conn = await pool.getConnection();
  const notifItems = [];
  let stokBerubah = [];
  let statusAkhir;

  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM transaksi WHERE order_id_midtrans=? FOR UPDATE', [n.order_id]);
    if (!rows[0]) {
      await conn.rollback();
      return { http: 404, body: { pesan: 'Order tidak ditemukan' } };
    }
    const trx = rows[0];
    if (Number(n.gross_amount) !== Number(trx.total_transaksi)) {
      await conn.rollback();
      return { http: 400, body: { pesan: 'Nominal tidak sesuai' } };
    }

    const status = mapStatus(n.transaction_status, n.fraud_status, trx.status_pembayaran);
    if (trx.status_pembayaran === 'Lunas' || trx.status_pembayaran === status) {
      await conn.commit();
      return { http: 200, body: { ok: true, status: trx.status_pembayaran } };
    }

    if (status === 'Lunas') {
      const [details] = await conn.query('SELECT * FROM detail_transaksi WHERE id_transaksi=?', [trx.id_transaksi]);
      stokBerubah = [];
      for (const d of details) {
        const [prodRows] = await conn.query(
          'SELECT nama_produk, stok_terakhir FROM produk WHERE id_produk=? FOR UPDATE',
          [d.id_produk]
        );
        const prod = prodRows[0];
        if (!prod || prod.stok_terakhir < d.jumlah_transaksi) {
          throw Object.assign(new Error('Stok tidak cukup saat pembayaran terkonfirmasi'), { status: 409 });
        }
        await conn.query('UPDATE produk SET stok_terakhir=stok_terakhir-? WHERE id_produk=?', [
          d.jumlah_transaksi,
          d.id_produk,
        ]);
        await conn.query(
          'INSERT INTO riwayat_stok (id_produk,jumlah_stok,arah,keterangan_stok) VALUES (?,?,?,?)',
          [d.id_produk, d.jumlah_transaksi, 'keluar', `Penjualan Midtrans #${trx.id_transaksi}`]
        );
        stokBerubah.push({
          nama: prod.nama_produk,
          jumlah: d.jumlah_transaksi,
          sebelum: prod.stok_terakhir,
          sesudah: prod.stok_terakhir - d.jumlah_transaksi,
        });
        notifItems.push({
          idProduk: d.id_produk,
          namaProduk: prod.nama_produk,
          stokSebelum: prod.stok_terakhir,
          stokSesudah: prod.stok_terakhir - d.jumlah_transaksi,
        });
      }
    }

    await conn.query('UPDATE transaksi SET status_pembayaran=? WHERE id_transaksi=?', [status, trx.id_transaksi]);
    await conn.commit();
    statusAkhir = status;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }

  for (const item of notifItems) {
    notifStok(item);
  }
  // [DITAMBAHKAN] Kirim stokBerubah saat status jadi Lunas
  const body = { ok: true, status: statusAkhir };
  if (statusAkhir === 'Lunas' && stokBerubah && stokBerubah.length > 0) {
    body.stokBerubah = stokBerubah;
  }
  return { http: 200, body };
}

router.post('/notification', async (req, res, next) => {
  const n = req.body;
  if (!validSignature(n.order_id, n.status_code, n.gross_amount, n.signature_key)) {
    return res.status(403).json({ pesan: 'Signature tidak valid' });
  }
  try {
    const hasil = await terapkanStatusMidtrans(n);
    res.status(hasil.http).json(hasil.body);
  } catch (e) {
    next(e);
  }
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

// Frontend hanya boleh MEMBACA status. Perubahan status tetap dari webhook / status terverifikasi Midtrans.
router.get('/status/:orderId', wajibLogin, async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId);
    const [rows] = await pool.query(
      'SELECT id_user, status_pembayaran, midtrans_payment_type, midtrans_bank, midtrans_va_number, midtrans_qr_string, midtrans_expiry_time, total_transaksi FROM transaksi WHERE order_id_midtrans=?',
      [orderId]
    );
    const trx = rows[0];
    if (!trx) return res.status(404).json({ pesan: 'Transaksi tidak ditemukan' });

    if (trx.status_pembayaran === 'Lunas') {
      return res.json({ transaction_status: 'settlement', status_pembayaran: 'Lunas', payment: trx });
    }

    let statusMidtrans;
    try {
      statusMidtrans = await coreApi.transaction.status(orderId);
    } catch (e) {
      const r = ringkasErrorMidtrans(e);
      if (String(r.httpStatus) === '404') {
        return res.json({
          transaction_status: trx.status_pembayaran.toLowerCase(),
          status_pembayaran: trx.status_pembayaran,
          payment: trx,
        });
      }
      throw Object.assign(new Error(`Gagal memeriksa status Midtrans: ${r.statusMessage}`), {
        status: String(r.httpStatus) === '401' ? 502 : 502,
      });
    }

    let hasilTerapkan = null;
    if (statusMidtrans?.transaction_status) {
      hasilTerapkan = await terapkanStatusMidtrans({
        ...statusMidtrans,
        order_id: orderId,
        gross_amount: statusMidtrans.gross_amount ?? `${trx.total_transaksi}.00`,
      });
    }
    const [baru] = await pool.query('SELECT status_pembayaran FROM transaksi WHERE order_id_midtrans=?', [orderId]);
    res.json({
      ...statusMidtrans,
      status_pembayaran: baru[0].status_pembayaran,
      ...(hasilTerapkan?.body?.stokBerubah ? { stokBerubah: hasilTerapkan.body.stokBerubah } : {}),
      payment: trx,
    });
  } catch (e) {
    next(e);
  }
});

export default router;
