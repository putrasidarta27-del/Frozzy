import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { pool } from '../db.js';
import { wajibLogin, khususPemilik } from '../middleware/auth.js';
import { notifStok } from '../services/notifikasiService.js'; // [DITAMBAHKAN]

const router = express.Router();

// Folder penyimpanan foto: backend/uploads
const UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Pengaturan multer: simpan ke disk, hanya JPG/PNG, maksimal 3MB
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Format foto harus JPG atau PNG'));
  },
});

// Membungkus multer supaya error upload jadi respons JSON yang rapi
function terimaFoto(req, res, next) {
  upload.single('foto')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ pesan: 'Ukuran foto maksimal 3MB' });
    }
    return res.status(400).json({ pesan: err.message });
  });
}

// Hapus file foto dari folder uploads (aman bila file tidak ada)
function hapusFile(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  fs.unlink(path.join(UPLOAD_DIR, path.basename(imageUrl)), () => {});
}

// Ubah teks angka menjadi integer, atau null bila bukan angka bulat >= 0
function keAngka(v) {
  const s = String(v ?? '').trim();
  return /^\d+$/.test(s) ? parseInt(s, 10) : null;
}

const SELECT_PRODUK = `
  SELECT p.id_produk, p.barcode, p.nama_produk, p.harga_jual, p.stok_terakhir,
         p.stok_minimum, p.deskripsi, p.image_url,
         p.id_kategori, k.nama_kategori AS kategori,
         p.id_lokasi, l.nama_lokasi AS lokasi,
         l.kode_lokasi, l.nama_freezer, l.kode_rak, l.keterangan AS keterangan_lokasi
  FROM produk p
  JOIN kategori k ON k.id_kategori = p.id_kategori
  JOIN lokasi l ON l.id_lokasi = p.id_lokasi
`;

async function ambilSatu(id) {
  const [rows] = await pool.query(`${SELECT_PRODUK} WHERE p.id_produk = ?`, [id]);
  return rows[0] || null;
}

// Cari id kategori dari namanya; null bila tidak ada
async function idKategori(nama) {
  const [rows] = await pool.query('SELECT id_kategori FROM kategori WHERE nama_kategori = ?', [nama]);
  return rows[0]?.id_kategori ?? null;
}

// Cari id lokasi dari namanya; bila nama kosong pakai lokasi pertama
async function idLokasi(nama) {
  if (!nama) {
    const [rows] = await pool.query('SELECT id_lokasi FROM lokasi ORDER BY id_lokasi LIMIT 1');
    return rows[0]?.id_lokasi ?? null;
  }
  const [rows] = await pool.query('SELECT id_lokasi FROM lokasi WHERE nama_lokasi = ?', [nama]);
  return rows[0]?.id_lokasi ?? null;
}

// ============================================================
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Format kode lokasi resmi: FZ-<FREEZER>-<RAK>  -> contoh FZ-A01-R01
//   - FREEZER : 1-6 karakter huruf/angka, contoh A01, B02, FRZ1
//   - RAK     : huruf R + 1-4 angka, contoh R01, R12
// ============================================================
const POLA_KODE_LOKASI = /^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$/;

// Normalisasi input kode lokasi: rapikan spasi, jadikan huruf besar.
function rapikanKodeLokasi(v) {
  return String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

// Pecah kode lokasi menjadi bagian freezer & rak.
function pecahKodeLokasi(kode) {
  const m = POLA_KODE_LOKASI.exec(kode);
  if (!m) return null;
  const [, freezer, rak] = kode.split('-');
  return { nama_freezer: freezer, kode_rak: rak };
}

// Cari id lokasi dari kode lokasinya (dipakai saat tambah/ubah produk).
async function idLokasiDariKode(kode) {
  const [rows] = await pool.query('SELECT id_lokasi FROM lokasi WHERE kode_lokasi = ?', [kode]);
  return rows[0]?.id_lokasi ?? null;
}

// Ambil satu baris lokasi lengkap dengan jumlah produk yang memakainya.
async function ambilLokasi(idLokasi) {
  const [rows] = await pool.query(
    `SELECT l.id_lokasi, l.nama_lokasi, l.kode_lokasi, l.nama_freezer, l.kode_rak,
            l.keterangan, l.dibuat_pada,
            (SELECT COUNT(*) FROM produk p WHERE p.id_lokasi = l.id_lokasi) AS jumlah_produk
       FROM lokasi l WHERE l.id_lokasi = ?`,
    [idLokasi]
  );
  return rows[0] || null;
}

// Semua rute produk wajib login
router.use(wajibLogin);

// GET /produk : daftar semua produk
router.get('/', async (req, res) => {
  const [rows] = await pool.query(`${SELECT_PRODUK} ORDER BY p.id_produk DESC`);
  res.json(rows);
});

// ============================================================
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Endpoint lokasi produk. Semua butuh login (Pegawai boleh MELIHAT).
// Perubahan lokasi mengikuti kebijakan manajemen produk: khusus Pemilik.
//
//   GET    /produk/lokasi                 -> daftar semua lokasi (+ jumlah produk)
//   GET    /produk/lokasi/freezer         -> daftar nama freezer (untuk filter)
//   GET    /produk/lokasi/cari?kode=FZ-A01-R01  -> cari lokasi berdasarkan kode
//   GET    /produk/lokasi/kode/:kode      -> detail lokasi berdasarkan kode
//   GET    /produk/:id/lokasi             -> lokasi utama sebuah produk
//   PUT    /produk/:id/lokasi             -> ubah kode lokasi produk (Pemilik)
// ============================================================

// GET /produk/lokasi : daftar lokasi; bisa difilter ?freezer=A01
router.get('/lokasi', async (req, res) => {
  const freezer = String(req.query.freezer ?? '').trim().toUpperCase();
  const params = [];
  let where = '';
  if (freezer) {
    where = 'WHERE UPPER(l.nama_freezer) = ?';
    params.push(freezer);
  }
  const [rows] = await pool.query(
    `SELECT l.id_lokasi, l.nama_lokasi, l.kode_lokasi, l.nama_freezer, l.kode_rak,
            l.keterangan, l.dibuat_pada,
            (SELECT COUNT(*) FROM produk p WHERE p.id_lokasi = l.id_lokasi) AS jumlah_produk
       FROM lokasi l ${where}
      ORDER BY l.nama_freezer ASC, l.kode_rak ASC, l.id_lokasi ASC`,
    params
  );
  res.json(rows);
});

// GET /produk/lokasi/freezer : daftar freezer yang benar-benar dipakai produk
router.get('/lokasi/freezer', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT l.nama_freezer AS freezer,
            COUNT(p.id_produk) AS jumlah_produk
       FROM lokasi l
       LEFT JOIN produk p ON p.id_lokasi = l.id_lokasi
      WHERE l.nama_freezer IS NOT NULL AND l.nama_freezer <> ''
      GROUP BY l.nama_freezer
      ORDER BY l.nama_freezer ASC`
  );
  res.json(rows);
});

// GET /produk/lokasi/cari?kode=FZ-A01 : cari lokasi berdasarkan (sebagian) kode
router.get('/lokasi/cari', async (req, res) => {
  const kode = rapikanKodeLokasi(req.query.kode);
  if (!kode) return res.status(400).json({ pesan: 'Parameter kode wajib diisi' });
  const [rows] = await pool.query(
    `SELECT l.id_lokasi, l.nama_lokasi, l.kode_lokasi, l.nama_freezer, l.kode_rak,
            l.keterangan, l.dibuat_pada,
            (SELECT COUNT(*) FROM produk p WHERE p.id_lokasi = l.id_lokasi) AS jumlah_produk
       FROM lokasi l
      WHERE l.kode_lokasi LIKE ?
      ORDER BY l.kode_lokasi ASC
      LIMIT 50`,
    [`%${kode}%`]
  );
  res.json(rows);
});

// GET /produk/lokasi/kode/:kode : detail satu lokasi berdasarkan kode persis
router.get('/lokasi/kode/:kode', async (req, res) => {
  const kode = rapikanKodeLokasi(req.params.kode);
  if (!POLA_KODE_LOKASI.test(kode)) {
    return res.status(400).json({ pesan: 'Format kode lokasi tidak valid. Gunakan format FZ-A01-R01' });
  }
  const idLokasiBaris = await idLokasiDariKode(kode);
  const lokasi = idLokasiBaris ? await ambilLokasi(idLokasiBaris) : null;
  if (!lokasi) return res.status(404).json({ pesan: 'Lokasi tidak ditemukan' });
  res.json(lokasi);
});

// GET /produk/:id/lokasi : lokasi utama sebuah produk
router.get('/:id/lokasi', async (req, res) => {
  const id = keAngka(req.params.id);
  const produk = id ? await ambilSatu(id) : null;
  if (!produk) return res.status(404).json({ pesan: 'Produk tidak ditemukan' });
  res.json({
    id_produk: produk.id_produk,
    nama_produk: produk.nama_produk,
    id_lokasi: produk.id_lokasi,
    lokasi: produk.lokasi,
    kode_lokasi: produk.kode_lokasi,
    nama_freezer: produk.nama_freezer,
    kode_rak: produk.kode_rak,
    keterangan: produk.keterangan_lokasi,
  });
});

// PUT /produk/:id/lokasi : ubah kode lokasi produk (khusus Pemilik)
router.put('/:id/lokasi', khususPemilik, async (req, res) => {
  const id = keAngka(req.params.id);
  const produk = id ? await ambilSatu(id) : null;
  if (!produk) return res.status(404).json({ pesan: 'Produk tidak ditemukan' });

  const kode = rapikanKodeLokasi(req.body.kode_lokasi);
  if (!kode) return res.status(400).json({ pesan: 'Kode lokasi wajib diisi, contoh: FZ-A01-R01' });
  if (!POLA_KODE_LOKASI.test(kode)) {
    return res.status(400).json({ pesan: 'Format kode lokasi tidak valid. Gunakan format FZ-A01-R01' });
  }

  const bagian = pecahKodeLokasi(kode);
  let idLokasiBaru = await idLokasiDariKode(kode);
  if (!idLokasiBaru) {
    const [buat] = await pool.query(
      `INSERT INTO lokasi (nama_lokasi, kode_lokasi, nama_freezer, kode_rak, keterangan)
       VALUES (?, ?, ?, ?, ?)`,
      [kode, kode, bagian.nama_freezer, bagian.kode_rak,
        req.body.keterangan ? String(req.body.keterangan).slice(0, 255) : null]
    );
    idLokasiBaru = buat.insertId;
  }

  // Hanya kolom lokasi yang diubah. Harga, stok, dan data transaksi tidak disentuh.
  await pool.query('UPDATE produk SET id_lokasi = ? WHERE id_produk = ?', [idLokasiBaru, id]);
  res.json(await ambilSatu(id));
});

// GET /produk/:id : satu produk
router.get('/:id', async (req, res) => {
  const id = keAngka(req.params.id);
  const produk = id ? await ambilSatu(id) : null;
  if (!produk) return res.status(404).json({ pesan: 'Produk tidak ditemukan' });
  res.json(produk);
});

// POST /produk : tambah produk (form-data, foto opsional di field "foto")
// [DITAMBAHKAN - FND-008] Hanya Pemilik yang boleh menambah produk.
router.post('/', khususPemilik, terimaFoto, async (req, res) => {
  const fotoBaru = req.file ? `/uploads/${req.file.filename}` : null;
  const batal = (kode, pesan) => {
    hapusFile(fotoBaru);
    return res.status(kode).json({ pesan });
  };

  const nama = String(req.body.nama_produk ?? '').trim();
  const barcode = String(req.body.barcode ?? '').trim();
  const harga = keAngka(req.body.harga_jual);
  const stok = keAngka(req.body.stok_terakhir);
  // [DITAMBAHKAN - FND-014] batas stok minimum per produk (opsional, default 10)
  const stokMinimum = req.body.stok_minimum !== undefined && req.body.stok_minimum !== ''
    ? keAngka(req.body.stok_minimum)
    : 10;
  const deskripsi = req.body.deskripsi ? String(req.body.deskripsi) : null;

  if (!nama || !barcode || harga === null || stok === null) {
    return batal(400, 'Nama produk, barcode, harga jual, dan stok wajib diisi dengan benar');
  }
  if (stokMinimum === null) return batal(400, 'Stok minimum harus bilangan bulat 0 atau lebih');
  if (nama.length > 100) return batal(400, 'Nama produk maksimal 100 karakter');
  if (barcode.length > 20) return batal(400, 'Barcode maksimal 20 karakter');

  const kategoriId = await idKategori(req.body.kategori);
  if (!kategoriId) return batal(400, 'Kategori tidak dikenal');

  // [DITAMBAHKAN - Fitur Lokasi] Produk baru WAJIB punya kode lokasi yang valid.
  // Kode dipakai untuk mencari baris lokasi; bila kodenya belum pernah dipakai,
  // baris lokasi baru dibuat otomatis (nama_lokasi = kode itu sendiri).
  //
  // [KOMPATIBILITAS] Klien lama hanya mengirim `lokasi` (nama lokasi). Bila
  // `kode_lokasi` tidak dikirim tetapi `lokasi` cocok dengan baris lokasi yang
  // sudah ada, baris itu dipakai tanpa memaksa klien lama berubah.
  const kodeLokasi = rapikanKodeLokasi(req.body.kode_lokasi);
  let lokasiId = null;
  if (!kodeLokasi && req.body.lokasi) {
    lokasiId = await idLokasi(String(req.body.lokasi));
    if (!lokasiId) return batal(400, 'Lokasi tidak dikenal');
  } else {
    if (!kodeLokasi) return batal(400, 'Kode lokasi wajib diisi, contoh: FZ-A01-R01');
    if (!POLA_KODE_LOKASI.test(kodeLokasi)) {
      return batal(400, 'Format kode lokasi tidak valid. Gunakan format FZ-A01-R01');
    }
    lokasiId = await idLokasiDariKode(kodeLokasi);
    if (!lokasiId) {
      const bagianLokasi = pecahKodeLokasi(kodeLokasi);
      const [buat] = await pool.query(
        `INSERT INTO lokasi (nama_lokasi, kode_lokasi, nama_freezer, kode_rak, keterangan)
         VALUES (?, ?, ?, ?, ?)`,
        [kodeLokasi, kodeLokasi, bagianLokasi.nama_freezer, bagianLokasi.kode_rak,
          req.body.keterangan_lokasi ? String(req.body.keterangan_lokasi).slice(0, 255) : null]
      );
      lokasiId = buat.insertId;
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [hasil] = await conn.query(
      `INSERT INTO produk (id_lokasi, id_kategori, barcode, nama_produk, harga_jual, stok_terakhir, stok_minimum, deskripsi, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [lokasiId, kategoriId, barcode, nama, harga, stok, stokMinimum, deskripsi, fotoBaru]
    );
    await conn.query(
      'INSERT INTO riwayat_stok (id_produk, jumlah_stok, arah, keterangan_stok) VALUES (?, ?, ?, ?)',
      [hasil.insertId, stok, 'masuk', 'Stok awal produk baru']
    );
    await conn.commit();
    res.status(201).json(await ambilSatu(hasil.insertId));
  } catch (e) {
    await conn.rollback();
    hapusFile(fotoBaru);
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ pesan: 'Barcode sudah dipakai produk lain' });
    }
    throw e;
  } finally {
    conn.release();
  }
});

// PUT /produk/:id : ubah produk (form-data; field yang tidak dikirim tidak berubah)
// [DITAMBAHKAN - FND-008] Hanya Pemilik yang boleh mengubah produk.
router.put('/:id', khususPemilik, terimaFoto, async (req, res) => {
  const fotoBaru = req.file ? `/uploads/${req.file.filename}` : null;
  const batal = (kode, pesan) => {
    hapusFile(fotoBaru);
    return res.status(kode).json({ pesan });
  };

  const id = keAngka(req.params.id);
  const lama = id ? await ambilSatu(id) : null;
  if (!lama) return batal(404, 'Produk tidak ditemukan');

  const b = req.body;
  const nama = b.nama_produk !== undefined ? String(b.nama_produk).trim() : lama.nama_produk;
  const barcode = b.barcode !== undefined ? String(b.barcode).trim() : lama.barcode;
  const harga = b.harga_jual !== undefined ? keAngka(b.harga_jual) : lama.harga_jual;
  const stok = b.stok_terakhir !== undefined ? keAngka(b.stok_terakhir) : lama.stok_terakhir;
  // [DITAMBAHKAN - FND-014] stok minimum bisa diubah Pemilik
  const stokMinimum = b.stok_minimum !== undefined && b.stok_minimum !== ''
    ? keAngka(b.stok_minimum)
    : (lama.stok_minimum ?? 10);
  const deskripsi = b.deskripsi !== undefined ? String(b.deskripsi) : lama.deskripsi;

  if (!nama || !barcode || harga === null || stok === null) {
    return batal(400, 'Nama produk, barcode, harga jual, dan stok harus diisi dengan benar');
  }
  if (stokMinimum === null) return batal(400, 'Stok minimum harus bilangan bulat 0 atau lebih');
  if (nama.length > 100) return batal(400, 'Nama produk maksimal 100 karakter');
  if (barcode.length > 20) return batal(400, 'Barcode maksimal 20 karakter');

  let kategoriId = lama.id_kategori;
  if (b.kategori !== undefined) {
    kategoriId = await idKategori(b.kategori);
    if (!kategoriId) return batal(400, 'Kategori tidak dikenal');
  }

  // [DITAMBAHKAN - Fitur Lokasi] Ubah kode lokasi produk (opsional).
  // Bila `kode_lokasi` tidak dikirim, lokasi lama TIDAK berubah.
  // Bila dikirim kosong -> ditolak (satu produk selalu punya satu lokasi utama).
  // Kode baru yang belum terdaftar otomatis dibuatkan baris lokasinya.
  let lokasiId = lama.id_lokasi;
  if (b.kode_lokasi !== undefined) {
    const kodeLokasi = rapikanKodeLokasi(b.kode_lokasi);
    if (!kodeLokasi) return batal(400, 'Kode lokasi tidak boleh kosong');
    if (!POLA_KODE_LOKASI.test(kodeLokasi)) {
      return batal(400, 'Format kode lokasi tidak valid. Gunakan format FZ-A01-R01');
    }
    const idBaru = await idLokasiDariKode(kodeLokasi);
    if (idBaru) {
      lokasiId = idBaru;
    } else {
      const bagian = pecahKodeLokasi(kodeLokasi);
      const [buat] = await pool.query(
        `INSERT INTO lokasi (nama_lokasi, kode_lokasi, nama_freezer, kode_rak, keterangan)
         VALUES (?, ?, ?, ?, ?)`,
        [kodeLokasi, kodeLokasi, bagian.nama_freezer, bagian.kode_rak,
          b.keterangan_lokasi ? String(b.keterangan_lokasi).slice(0, 255) : null]
      );
      lokasiId = buat.insertId;
    }
  }

  const imageUrl = fotoBaru || lama.image_url;
  const selisih = stok - lama.stok_terakhir;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE produk SET id_lokasi = ?, id_kategori = ?, barcode = ?, nama_produk = ?,
              harga_jual = ?, stok_terakhir = ?, stok_minimum = ?, deskripsi = ?, image_url = ?
       WHERE id_produk = ?`,
      [lokasiId, kategoriId, barcode, nama, harga, stok, stokMinimum, deskripsi, imageUrl, id]
    );
    if (selisih !== 0) {
      await conn.query(
        'INSERT INTO riwayat_stok (id_produk, jumlah_stok, arah, keterangan_stok) VALUES (?, ?, ?, ?)',
        [id, Math.abs(selisih), selisih > 0 ? 'masuk' : 'keluar', 'Penyesuaian stok (edit produk)']
      );
    }
    await conn.commit();
    if (fotoBaru) hapusFile(lama.image_url); // foto lama sudah tidak dipakai

    // [DITAMBAHKAN] Cek stok menipis/habis bila stok berubah lewat edit produk.
    // Tidak di-await dan tidak melempar error.
    notifStok({
      idProduk: id,
      namaProduk: nama,
      stokSebelum: lama.stok_terakhir,
      stokSesudah: stok,
    });

    res.json(await ambilSatu(id));
  } catch (e) {
    await conn.rollback();
    hapusFile(fotoBaru);
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ pesan: 'Barcode sudah dipakai produk lain' });
    }
    throw e;
  } finally {
    conn.release();
  }
});

// DELETE /produk/:id : hapus produk
// [DITAMBAHKAN - FND-008] Hanya Pemilik yang boleh menghapus produk.
router.delete('/:id', khususPemilik, async (req, res) => {
  const id = keAngka(req.params.id);
  const lama = id ? await ambilSatu(id) : null;
  if (!lama) return res.status(404).json({ pesan: 'Produk tidak ditemukan' });

  // Produk yang sudah pernah terjual tidak boleh dihapus (menjaga riwayat transaksi)
  const [dipakai] = await pool.query(
    'SELECT COUNT(*) AS jumlah FROM detail_transaksi WHERE id_produk = ?',
    [id]
  );
  if (dipakai[0].jumlah > 0) {
    return res.status(409).json({ pesan: 'Produk sudah dipakai di transaksi, tidak bisa dihapus' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM riwayat_stok WHERE id_produk = ?', [id]);
    await conn.query('DELETE FROM produk WHERE id_produk = ?', [id]);
    await conn.commit();
    hapusFile(lama.image_url);
    res.json({ pesan: 'Produk berhasil dihapus' });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

export default router;
