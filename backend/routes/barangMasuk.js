// backend/routes/barangMasuk.js
// [DITAMBAHKAN - FND-005] Fitur Restock / Barang Masuk.
// Stok bertambah otomatis, riwayat_stok mencatat penambahan, nilai stok sebelum
// dan sesudah disimpan di tabel barang_masuk. Semua dalam satu transaksi database.
//
// Hak akses:
//   POST   /barang-masuk          -> Pemilik  (mencatat barang masuk)
//   GET    /barang-masuk          -> Pemilik  (riwayat restock)
//   GET    /barang-masuk/produk   -> Pemilik & Pegawai (stok saat ini untuk form)

import { Router } from 'express';
import { pool } from '../db.js';
import { wajibLogin, khususPemilik } from '../middleware/auth.js';
import { notifStok } from '../services/notifikasiService.js';

const router = Router();
const MAKS_JUMLAH = 100000;

function keAngka(v) {
  const s = String(v ?? '').trim();
  return /^\d+$/.test(s) ? parseInt(s, 10) : null;
}

router.use(wajibLogin);

// GET /barang-masuk/produk : daftar produk + stok saat ini (untuk form restock)
router.get('/produk', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id_produk, p.barcode, p.nama_produk, p.stok_terakhir, p.stok_minimum,
            k.nama_kategori, l.nama_lokasi
     FROM produk p
     LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
     LEFT JOIN lokasi l ON l.id_lokasi = p.id_lokasi
     ORDER BY p.nama_produk`
  );
  res.json(rows);
});

// POST /barang-masuk : catat barang masuk (khusus Pemilik)
// Body: { id_produk, jumlah_masuk, keterangan, tgl_masuk? }
router.post('/', khususPemilik, async (req, res) => {
  const idProduk = keAngka(req.body.id_produk);
  const jumlah = keAngka(req.body.jumlah_masuk);
  const keterangan = req.body.keterangan ? String(req.body.keterangan).trim().slice(0, 255) : null;

  if (!idProduk) return res.status(400).json({ pesan: 'Produk wajib dipilih' });
  if (!jumlah || jumlah <= 0) return res.status(400).json({ pesan: 'Jumlah masuk harus bilangan bulat lebih dari 0' });
  if (jumlah > MAKS_JUMLAH) return res.status(400).json({ pesan: `Jumlah masuk maksimal ${MAKS_JUMLAH}` });

  // Tanggal masuk opsional; bila kosong pakai waktu server.
  let tglMasuk = new Date();
  if (req.body.tgl_masuk) {
    const d = new Date(req.body.tgl_masuk);
    if (Number.isNaN(d.getTime())) return res.status(400).json({ pesan: 'Format tanggal masuk tidak valid' });
    tglMasuk = d;
  }

  const conn = await pool.getConnection();
  let namaProduk = '';
  let stokSebelum = 0;
  let stokSesudah = 0;
  try {
    await conn.beginTransaction();

    // Kunci baris produk supaya tidak bentrok dengan penjualan bersamaan.
    const [produk] = await conn.query(
      'SELECT id_produk, nama_produk, stok_terakhir FROM produk WHERE id_produk = ? FOR UPDATE',
      [idProduk]
    );
    if (produk.length === 0) {
      await conn.rollback();
      return res.status(404).json({ pesan: 'Produk tidak ditemukan' });
    }

    namaProduk = produk[0].nama_produk;
    stokSebelum = produk[0].stok_terakhir;
    stokSesudah = stokSebelum + jumlah;

    await conn.query('UPDATE produk SET stok_terakhir = ? WHERE id_produk = ?', [stokSesudah, idProduk]);

    const [hasil] = await conn.query(
      `INSERT INTO barang_masuk (id_produk, id_user, jumlah_masuk, stok_sebelum, stok_sesudah, keterangan, tgl_masuk)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [idProduk, Number(req.user.sub), jumlah, stokSebelum, stokSesudah, keterangan, tglMasuk]
    );

    await conn.query(
      'INSERT INTO riwayat_stok (id_produk, jumlah_stok, arah, keterangan_stok) VALUES (?, ?, ?, ?)',
      [idProduk, jumlah, 'masuk', `Barang masuk #${hasil.insertId}`]
    );

    await conn.commit();

    // Cek stok menipis tidak diperlukan untuk penambahan stok, tetapi notifStok
    // aman dipanggil (tidak mengirim apa pun jika stok tidak menipis).
    notifStok({ idProduk, namaProduk, stokSebelum, stokSesudah });

    res.status(201).json({
      id_masuk: hasil.insertId,
      id_produk: idProduk,
      nama_produk: namaProduk,
      jumlah_masuk: jumlah,
      stok_sebelum: stokSebelum,
      stok_sesudah: stokSesudah,
      keterangan,
      tgl_masuk: tglMasuk,
      pesan: 'Barang masuk berhasil dicatat',
    });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

// GET /barang-masuk : riwayat barang masuk (khusus Pemilik)
router.get('/', khususPemilik, async (req, res) => {
  const batas = Math.min(keAngka(req.query.limit) || 100, 500);
  const [rows] = await pool.query(
    `SELECT b.id_masuk, b.id_produk, p.nama_produk, p.barcode,
            b.jumlah_masuk, b.stok_sebelum, b.stok_sesudah, b.keterangan, b.tgl_masuk,
            u.nama AS petugas
     FROM barang_masuk b
     JOIN produk p ON p.id_produk = b.id_produk
     JOIN users u ON u.id = b.id_user
     ORDER BY b.tgl_masuk DESC, b.id_masuk DESC
     LIMIT ?`,
    [batas]
  );
  res.json(rows);
});

export default router;
