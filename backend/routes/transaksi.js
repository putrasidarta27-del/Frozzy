import express from 'express';
import { pool } from '../db.js';
import { wajibLogin, pemilikAtauPegawai } from '../middleware/auth.js';
import { notifStok } from '../services/notifikasiService.js'; // [DITAMBAHKAN]

const router = express.Router();

// Pengaturan yang mudah diubah
const METODE_VALID = ['Tunai', 'QRIS', 'Transfer'];
// [DIUBAH - FND-002] Kanal penjualan bisa dipilih: toko/offline atau online (manual).
// Integrasi API marketplace TIDAK dilakukan; pencatatan online hanya manual.
const KANAL_VALID = { Toko: 1, Online: 0 };
const NAMA_KANAL = { 1: 'Toko', 0: 'Online' };
const MAKS_ITEM = 50;

const dua = (n) => String(n).padStart(2, '0');

// Kode TRX-YYYYMMDD-NNN dibuat dari tanggal transaksi + id_transaksi
function buatKode(tgl, id) {
  const d = new Date(tgl);
  const tanggal = `${d.getFullYear()}${dua(d.getMonth() + 1)}${dua(d.getDate())}`;
  return `TRX-${tanggal}-${String(id).padStart(3, '0')}`;
}

function keAngka(v) {
  const s = String(v ?? '').trim();
  return /^\d+$/.test(s) ? parseInt(s, 10) : null;
}

const SELECT_HEADER = `
  SELECT t.id_transaksi, t.id_user, t.nama_pembeli, t.tgl_transaksi, t.total_transaksi,
         t.kanal_penjualan, t.kanal, t.metode_transaksi, t.status_pembayaran, t.order_id_midtrans, u.nama AS kasir,
         (SELECT COALESCE(SUM(d.jumlah_transaksi), 0)
            FROM detail_transaksi d WHERE d.id_transaksi = t.id_transaksi) AS jumlah_item
  FROM transaksi t
  LEFT JOIN users u ON u.id = t.id_user
`;

function formatHeader(row) {
  return {
    id_transaksi: row.id_transaksi,
    kode: buatKode(row.tgl_transaksi, row.id_transaksi),
    nama_pembeli: row.nama_pembeli || null,
    tanggal: row.tgl_transaksi,
    total_transaksi: row.total_transaksi,
    metode: row.metode_transaksi,
    status_pembayaran: row.status_pembayaran,
    order_id_midtrans: row.order_id_midtrans,
    kanal: row.kanal || NAMA_KANAL[row.kanal_penjualan] || 'Toko',
    kasir: row.kasir,
    id_user: row.id_user,
    jumlah_item: Number(row.jumlah_item),
  };
}

async function ambilDetail(id) {
  const [h] = await pool.query(`${SELECT_HEADER} WHERE t.id_transaksi = ?`, [id]);
  if (!h[0]) return null;
  const [items] = await pool.query(
    `SELECT d.id_produk, p.barcode, p.nama_produk, d.jumlah_transaksi AS jumlah,
            d.harga_satuan, d.subtotal, p.image_url,
            l.kode_lokasi, l.nama_lokasi AS lokasi, l.nama_freezer, l.kode_rak
     FROM detail_transaksi d
     JOIN produk p ON p.id_produk = d.id_produk
     LEFT JOIN lokasi l ON l.id_lokasi = p.id_lokasi
     WHERE d.id_transaksi = ?
     ORDER BY d.id_detail`,
    [id]
  );
  return { ...formatHeader(h[0]), items };
}

// Semua rute transaksi wajib login. Riwayat dapat dibaca Pemilik dan Pegawai.
router.use(wajibLogin);

// POST /transaksi : buat transaksi penjualan
// Body JSON: { "metode": "Tunai", "items": [ { "id_produk": 3, "jumlah": 2 } ] }
// Harga dan total dihitung oleh server dari database, bukan dari aplikasi.
router.post('/', async (req, res) => {
  const metode = String(req.body.metode ?? '').trim();
  if (!METODE_VALID.includes(metode)) {
    return res.status(400).json({ pesan: `Metode pembayaran harus salah satu dari: ${METODE_VALID.join(', ')}` });
  }

  const mentah = req.body.items;
  if (!Array.isArray(mentah) || mentah.length === 0) {
    return res.status(400).json({ pesan: 'Keranjang kosong' });
  }
  if (mentah.length > MAKS_ITEM) {
    return res.status(400).json({ pesan: `Maksimal ${MAKS_ITEM} jenis produk per transaksi` });
  }

  // [DIUBAH - FND-002] Kanal penjualan opsional; default 'Toko' agar alur lama tetap jalan.
  const namaKanal = req.body.kanal === undefined ? 'Toko' : String(req.body.kanal).trim();
  if (!Object.prototype.hasOwnProperty.call(KANAL_VALID, namaKanal)) {
    return res.status(400).json({ pesan: 'Kanal penjualan harus Toko atau Online' });
  }
  const kanalAngka = KANAL_VALID[namaKanal];

  const namaPembeliMentah = req.body.nama_pembeli ?? req.body.namaPembeli;
  const namaPembeli = typeof namaPembeliMentah === 'string' ? namaPembeliMentah.trim().slice(0, 100) || null : null;

  // Gabungkan item yang produknya sama
  const gabung = new Map();
  for (const it of mentah) {
    const id = keAngka(it?.id_produk);
    const jumlah = keAngka(it?.jumlah);
    // [DITAMBAHKAN - FND-013] keAngka() sudah menolak 0, negatif, dan non-bulat,
    // tetapi pesannya diperjelas supaya kesalahan input mudah dipahami.
    if (!id) {
      return res.status(400).json({ pesan: 'id_produk harus bilangan bulat lebih dari 0' });
    }
    if (!jumlah) {
      return res.status(400).json({ pesan: 'Jumlah produk harus bilangan bulat lebih dari 0' });
    }
    gabung.set(id, (gabung.get(id) || 0) + jumlah);
  }
  const ids = [...gabung.keys()];

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Kunci baris produk supaya stok tidak bentrok dengan transaksi lain
    const [produk] = await conn.query(
      'SELECT id_produk, nama_produk, harga_jual, stok_terakhir FROM produk WHERE id_produk IN (?) FOR UPDATE',
      [ids]
    );

    if (produk.length !== ids.length) {
      await conn.rollback();
      return res.status(404).json({ pesan: 'Ada produk di keranjang yang tidak ditemukan' });
    }

    let total = 0;
    for (const p of produk) {
      const jumlah = gabung.get(p.id_produk);
      if (p.stok_terakhir < jumlah) {
        await conn.rollback();
        return res.status(409).json({
          pesan: `Stok "${p.nama_produk}" tidak cukup (tersisa ${p.stok_terakhir}, diminta ${jumlah})`,
        });
      }
      total += p.harga_jual * jumlah;
    }

    const [hasil] = await conn.query(
      'INSERT INTO transaksi (id_user, nama_pembeli, total_transaksi, kanal_penjualan, kanal, metode_transaksi) VALUES (?, ?, ?, ?, ?, ?)',
      [Number(req.user.sub), namaPembeli, total, kanalAngka, namaKanal, metode]
    );
    const idTransaksi = hasil.insertId;

    for (const p of produk) {
      const jumlah = gabung.get(p.id_produk);
      await conn.query(
        'INSERT INTO detail_transaksi (id_transaksi, id_produk, jumlah_transaksi, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?)',
        [idTransaksi, p.id_produk, jumlah, p.harga_jual, p.harga_jual * jumlah]
      );
      await conn.query(
        'UPDATE produk SET stok_terakhir = stok_terakhir - ? WHERE id_produk = ?',
        [jumlah, p.id_produk]
      );
      await conn.query(
        'INSERT INTO riwayat_stok (id_produk, jumlah_stok, arah, keterangan_stok) VALUES (?, ?, ?, ?)',
        [p.id_produk, jumlah, 'keluar', `Penjualan transaksi #${idTransaksi}`]
      );
    }

    await conn.commit();

    // [DITAMBAHKAN] Cek stok menipis/habis SETELAH transaksi tersimpan.
    // Tidak di-await dan tidak melempar error, jadi transaksi tidak ikut gagal.
    for (const p of produk) {
      notifStok({
        idProduk: p.id_produk,
        namaProduk: p.nama_produk,
        stokSebelum: p.stok_terakhir,
        stokSesudah: p.stok_terakhir - gabung.get(p.id_produk),
      });
    }

    res.status(201).json(await ambilDetail(idTransaksi));
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

// GET /transaksi : daftar seluruh transaksi pelanggan (tanpa filter akun pembuat).
router.get('/', pemilikAtauPegawai, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const [rows] = await pool.query(`${SELECT_HEADER} ORDER BY t.tgl_transaksi DESC, t.id_transaksi DESC`);
  res.json(rows.map(formatHeader));
});

// GET /transaksi/:id : satu transaksi lengkap dengan itemnya (untuk nota)
router.get('/:id', pemilikAtauPegawai, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const id = keAngka(req.params.id);
  const detail = id ? await ambilDetail(id) : null;
  if (!detail) return res.status(404).json({ pesan: 'Transaksi tidak ditemukan' });
  res.json(detail);
});

// Transaksi yang sudah tersimpan / lunas tidak boleh diubah atau dihapus
router.put('/:id', (req, res) => {
  res.status(409).json({ pesan: 'Transaksi yang sudah tersimpan tidak dapat diubah' });
});
router.patch('/:id', (req, res) => {
  res.status(409).json({ pesan: 'Transaksi yang sudah tersimpan tidak dapat diubah' });
});
router.delete('/:id', (req, res) => {
  res.status(409).json({ pesan: 'Transaksi yang sudah tersimpan tidak dapat dihapus' });
});

export default router;
