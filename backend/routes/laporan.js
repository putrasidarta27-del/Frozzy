// backend/routes/laporan.js
// [DITAMBAHKAN - FND-003] Laporan penjualan harian & mingguan.
// Semua perhitungan memakai agregasi SQL di backend, BUKAN memfilter daftar riwayat
// di frontend.
//
// Aturan "penjualan berhasil":
//   - Metode Tunai : selalu Lunas (alur tunai menyimpan status_pembayaran default 'Lunas')
//   - QRIS/Transfer: hanya status_pembayaran = 'Lunas' (hasil settlement webhook)
//   Jadi Pending / Batal / Expired / Gagal TIDAK dihitung.
//
// Hak akses: khusus Pemilik (laporan bisnis).

import { Router } from 'express';
import { pool } from '../db.js';
import { wajibLogin, khususPemilik } from '../middleware/auth.js';
import ExcelJS from 'exceljs';

const router = Router();

router.use(wajibLogin, khususPemilik);

// Kondisi SQL untuk transaksi yang benar-benar berhasil (uang masuk).
const SYARAT_LUNAS = `t.status_pembayaran = 'Lunas'`;

// Ubah 'YYYY-MM-DD' menjadi Date lokal, atau null.
function keTanggal(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatTanggal(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Ringkasan agregat pada rentang [awal, akhir] (inklusif, per hari penuh).
async function ringkasanRentang(awal, akhir) {
  const [ringkas] = await pool.query(
    `SELECT COALESCE(SUM(t.total_transaksi), 0) AS omzet,
            COUNT(*) AS jumlah_transaksi,
            COALESCE((SELECT SUM(d.jumlah_transaksi)
                        FROM detail_transaksi d
                        JOIN transaksi t2 ON t2.id_transaksi = d.id_transaksi
                       WHERE t2.tgl_transaksi BETWEEN ? AND ?
                         AND ${SYARAT_LUNAS.replace('t.', 't2.')}), 0) AS jumlah_produk
       FROM transaksi t
      WHERE t.tgl_transaksi BETWEEN ? AND ?
        AND ${SYARAT_LUNAS}`,
    [awal, akhir, awal, akhir]
  );

  const [daftar] = await pool.query(
    `SELECT t.id_transaksi, t.tgl_transaksi, t.total_transaksi, t.metode_transaksi,
            COALESCE(t.kanal, 'Toko') AS kanal, u.nama AS kasir,
            (SELECT COALESCE(SUM(d.jumlah_transaksi), 0)
               FROM detail_transaksi d WHERE d.id_transaksi = t.id_transaksi) AS jumlah_item
       FROM transaksi t
       JOIN users u ON u.id = t.id_user
      WHERE t.tgl_transaksi BETWEEN ? AND ?
        AND ${SYARAT_LUNAS}
      ORDER BY t.tgl_transaksi DESC, t.id_transaksi DESC`,
    [awal, akhir]
  );

  // Produk terlaris pada rentang tersebut
  const [produk] = await pool.query(
    `SELECT p.id_produk, p.nama_produk,
            SUM(d.jumlah_transaksi) AS jumlah_terjual,
            SUM(d.subtotal) AS total
       FROM detail_transaksi d
       JOIN transaksi t ON t.id_transaksi = d.id_transaksi
       JOIN produk p ON p.id_produk = d.id_produk
      WHERE t.tgl_transaksi BETWEEN ? AND ?
        AND ${SYARAT_LUNAS}
      GROUP BY p.id_produk, p.nama_produk
      ORDER BY jumlah_terjual DESC
      LIMIT 20`,
    [awal, akhir]
  );

  return {
    omzet: Number(ringkas[0].omzet),
    jumlah_transaksi: Number(ringkas[0].jumlah_transaksi),
    jumlah_produk: Number(ringkas[0].jumlah_produk),
    transaksi: daftar.map((r) => ({ ...r, jumlah_item: Number(r.jumlah_item) })),
    produk_terjual: produk.map((r) => ({ ...r, jumlah_terjual: Number(r.jumlah_terjual), total: Number(r.total) })),
  };
}

function tanggalIndonesia(iso) {
  if (!iso) return '-';
  const [y, m, d] = String(iso).split('-');
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d} ${bulan[Number(m) - 1]} ${y}`;
}

function lebarKolom(sheet, lebar) {
  lebar.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

function headerSheet(sheet, title, period) {
  sheet.mergeCells('A1:D1');
  sheet.getCell('A1').value = title;
  sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF0052CC' } };
  sheet.getCell('A1').alignment = { horizontal: 'center' };
  sheet.mergeCells('A2:D2');
  sheet.getCell('A2').value = `Periode: ${period}`;
  sheet.mergeCells('A3:D3');
  sheet.getCell('A3').value = `Tanggal dibuat: ${new Date().toLocaleString('id-ID')}`;
  sheet.addRow([]);
}

// GET /laporan/export-xlsx?jenis=harian|mingguan|rentang&tanggal=...&dari=...&sampai=...
// Menggunakan data backend yang sama dengan layar laporan. Format Excel nyata (.xlsx).
router.get('/export-xlsx', async (req, res) => {
  const jenis = String(req.query.jenis || 'harian').trim();
  let awal;
  let akhir;
  let period;
  let ringkasanHarian = null;

  if (jenis === 'mingguan') {
    const akhiran = keTanggal(req.query.tanggal) || new Date();
    akhir = new Date(akhiran); akhir.setHours(23, 59, 59, 999);
    awal = new Date(akhiran); awal.setDate(awal.getDate() - 6); awal.setHours(0, 0, 0, 0);
    period = `${tanggalIndonesia(formatTanggal(awal))} – ${tanggalIndonesia(formatTanggal(akhiran))}`;

    const [perHari] = await pool.query(
      `SELECT DATE(t.tgl_transaksi) AS hari,
              COALESCE(SUM(t.total_transaksi), 0) AS omzet,
              COUNT(*) AS jumlah_transaksi
         FROM transaksi t
        WHERE t.tgl_transaksi BETWEEN ? AND ?
          AND ${SYARAT_LUNAS}
        GROUP BY DATE(t.tgl_transaksi)
        ORDER BY hari`,
      [awal, akhir]
    );
    const peta = new Map(perHari.map((r) => [String(r.hari).slice(0, 10), r]));
    ringkasanHarian = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(awal); d.setDate(awal.getDate() + i);
      const key = formatTanggal(d);
      const baris = peta.get(key);
      ringkasanHarian.push({
        tanggal: key,
        omzet: baris ? Number(baris.omzet) : 0,
        jumlah_transaksi: baris ? Number(baris.jumlah_transaksi) : 0,
      });
    }
  } else if (jenis === 'rentang') {
    const dari = keTanggal(req.query.dari);
    const sampai = keTanggal(req.query.sampai);
    if (!dari || !sampai) return res.status(400).json({ pesan: 'Tanggal rentang tidak valid.' });
    if (dari > sampai) return res.status(400).json({ pesan: 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.' });
    awal = new Date(dari); awal.setHours(0, 0, 0, 0);
    akhir = new Date(sampai); akhir.setHours(23, 59, 59, 999);
    period = `${tanggalIndonesia(formatTanggal(dari))} – ${tanggalIndonesia(formatTanggal(sampai))}`;
  } else {
    const tanggal = keTanggal(req.query.tanggal) || new Date();
    awal = new Date(tanggal); awal.setHours(0, 0, 0, 0);
    akhir = new Date(tanggal); akhir.setHours(23, 59, 59, 999);
    period = tanggalIndonesia(formatTanggal(tanggal));
  }

  const data = await ringkasanRentang(awal, akhir);
  if (data.transaksi.length === 0) {
    return res.status(404).json({ pesan: 'Laporan tidak memiliki data untuk diunduh.' });
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Frozzy';
  workbook.created = new Date();

  const sheetRingkas = workbook.addWorksheet('Ringkasan');
  headerSheet(sheetRingkas, 'LAPORAN PENJUALAN FROZZY', period);
  lebarKolom(sheetRingkas, [28, 20, 20, 20]);
  sheetRingkas.addRow(['Ringkasan', 'Nilai', '', '']);
  const headerRingkas = sheetRingkas.lastRow;
  headerRingkas.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRingkas.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0052CC' } };
  sheetRingkas.addRow(['Total Omzet', data.omzet]);
  sheetRingkas.getCell(`B${sheetRingkas.lastRow.number}`).numFmt = '"Rp"#,##0';
  sheetRingkas.addRow(['Jumlah Transaksi', data.jumlah_transaksi]);
  sheetRingkas.addRow(['Jumlah Produk Terjual', data.jumlah_produk]);
  sheetRingkas.addRow(['Tanggal Pembuatan', new Date()]);
  sheetRingkas.getCell(`B${sheetRingkas.lastRow.number}`).numFmt = 'dd-mm-yyyy hh:mm';

  if (ringkasanHarian) {
    const sheetHari = workbook.addWorksheet('Ringkasan Harian');
    headerSheet(sheetHari, 'RINGKASAN PENJUALAN PER HARI', period);
    lebarKolom(sheetHari, [14, 18, 18]);
    const hariHeader = sheetHari.addRow(['Tanggal', 'Omzet', 'Jumlah Transaksi']);
    hariHeader.font = { bold: true };
    hariHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    for (const h of ringkasanHarian) {
      const row = sheetHari.addRow([new Date(`${h.tanggal}T00:00:00`), h.omzet, h.jumlah_transaksi]);
      row.getCell(1).numFmt = 'dd-mm-yyyy';
      row.getCell(2).numFmt = '"Rp"#,##0';
    }
  }

  const sheetProduk = workbook.addWorksheet('Produk Terlaris');
  headerSheet(sheetProduk, 'PRODUK TERLARIS', period);
  lebarKolom(sheetProduk, [12, 34, 18, 18]);
  const produkHeader = sheetProduk.addRow(['Peringkat', 'Nama Produk', 'Jumlah Terjual', 'Total Penjualan']);
  produkHeader.font = { bold: true };
  produkHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  data.produk_terjual.forEach((p, index) => {
    const row = sheetProduk.addRow([index + 1, p.nama_produk, p.jumlah_terjual, p.total]);
    row.getCell(4).numFmt = '"Rp"#,##0';
  });
  sheetProduk.addRow(['', 'TOTAL', data.jumlah_produk, data.omzet]);
  const totalProduk = sheetProduk.lastRow;
  totalProduk.font = { bold: true };
  totalProduk.getCell(4).numFmt = '"Rp"#,##0';

  const sheetTransaksi = workbook.addWorksheet('Transaksi');
  headerSheet(sheetTransaksi, 'DAFTAR TRANSAKSI LUNAS', period);
  lebarKolom(sheetTransaksi, [18, 22, 16, 14, 24, 16, 18]);
  const trxHeader = sheetTransaksi.addRow([
    'Nomor Transaksi', 'Tanggal', 'Metode', 'Kanal', 'Kasir', 'Jumlah Item', 'Total',
  ]);
  trxHeader.font = { bold: true };
  trxHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  data.transaksi.forEach((t) => {
    const row = sheetTransaksi.addRow([
      `TRX-${String(t.id_transaksi).padStart(3, '0')}`,
      new Date(t.tgl_transaksi),
      t.metode_transaksi,
      t.kanal,
      t.kasir,
      t.jumlah_item,
      t.total_transaksi,
    ]);
    row.getCell(2).numFmt = 'dd-mm-yyyy hh:mm';
    row.getCell(7).numFmt = '"Rp"#,##0';
  });
  const trxTotal = sheetTransaksi.addRow(['', '', '', '', 'TOTAL', data.jumlah_produk, data.omzet]);
  trxTotal.font = { bold: true };
  trxTotal.getCell(7).numFmt = '"Rp"#,##0';

  const buffer = await workbook.xlsx.writeBuffer();
  const jenisNama = jenis === 'rentang' ? 'Rentang' : jenis === 'mingguan' ? 'Mingguan' : 'Harian';
  const namaTanggal = jenis === 'rentang'
    ? `${formatTanggal(awal)}_${formatTanggal(akhir)}`
    : formatTanggal(akhir);
  const filename = `Laporan_Penjualan_${jenisNama}_${namaTanggal}.xlsx`;
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}"`,
  });
  res.send(Buffer.from(buffer));
});

// GET /laporan/harian?tanggal=YYYY-MM-DD  (default hari ini)
router.get('/harian', async (req, res) => {
  const tanggal = keTanggal(req.query.tanggal) || new Date();
  const awal = new Date(tanggal); awal.setHours(0, 0, 0, 0);
  const akhir = new Date(tanggal); akhir.setHours(23, 59, 59, 999);

  const data = await ringkasanRentang(awal, akhir);
  res.json({ jenis: 'harian', tanggal: formatTanggal(tanggal), ...data });
});

// GET /laporan/mingguan?tanggal=YYYY-MM-DD  (7 hari terakhir, hari `tanggal` sebagai akhir)
router.get('/mingguan', async (req, res) => {
  const akhiran = keTanggal(req.query.tanggal) || new Date();
  const akhir = new Date(akhiran); akhir.setHours(23, 59, 59, 999);
  const awal = new Date(akhiran); awal.setDate(awal.getDate() - 6); awal.setHours(0, 0, 0, 0);

  const data = await ringkasanRentang(awal, akhir);

  // Ringkasan per hari (7 hari)
  const [perHari] = await pool.query(
    `SELECT DATE(t.tgl_transaksi) AS hari,
            COALESCE(SUM(t.total_transaksi), 0) AS omzet,
            COUNT(*) AS jumlah_transaksi
       FROM transaksi t
      WHERE t.tgl_transaksi BETWEEN ? AND ?
        AND ${SYARAT_LUNAS}
      GROUP BY DATE(t.tgl_transaksi)
      ORDER BY hari`,
    [awal, akhir]
  );

  // Lengkapi hari yang kosong supaya grafik/tabel tetap 7 baris
  const peta = new Map(perHari.map((r) => [String(r.hari).slice(0, 10), r]));
  const ringkasanHarian = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(awal); d.setDate(awal.getDate() + i);
    const key = formatTanggal(d);
    const baris = peta.get(key);
    ringkasanHarian.push({
      tanggal: key,
      omzet: baris ? Number(baris.omzet) : 0,
      jumlah_transaksi: baris ? Number(baris.jumlah_transaksi) : 0,
    });
  }

  res.json({
    jenis: 'mingguan',
    dari: formatTanggal(awal),
    sampai: formatTanggal(akhiran),
    ...data,
    ringkasan_harian: ringkasanHarian,
  });
});

// GET /laporan/rentang?dari=YYYY-MM-DD&sampai=YYYY-MM-DD
router.get('/rentang', async (req, res) => {
  const dari = keTanggal(req.query.dari) || new Date(new Date().setDate(new Date().getDate() - 6));
  const sampai = keTanggal(req.query.sampai) || new Date();
  if (dari > sampai) return res.status(400).json({ pesan: 'Tanggal "dari" tidak boleh setelah "sampai"' });

  const awal = new Date(dari); awal.setHours(0, 0, 0, 0);
  const akhir = new Date(sampai); akhir.setHours(23, 59, 59, 999);

  const data = await ringkasanRentang(awal, akhir);
  res.json({ jenis: 'rentang', dari: formatTanggal(dari), sampai: formatTanggal(sampai), ...data });
});

export default router;
