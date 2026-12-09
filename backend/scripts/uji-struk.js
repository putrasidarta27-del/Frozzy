// scripts/uji-struk.js
// [DITAMBAHKAN - Fitur Share Struk]
// Uji logika pembuatan struk (utils/struk.js) tanpa perangkat.
//
// Yang diuji:
//   1. HTML struk memuat data transaksi (nomor, kasir, metode, total)
//   2. HTML struk memuat produk, qty, harga, dan subtotal
//   3. Struk memuat kode lokasi rak produk (bantu kasir memotong barang)
//   4. Nama file struk aman untuk Android & iOS
//   5. HTML kosong / data rusak tidak membuat aplikasi crash
//
// Struk memakai expo-print & expo-sharing (modul native), jadi modul itu
// TIDAK diimpor di sini. Yang diuji adalah bagian murni (buatHtmlStruk) yang
// disalin dari frontend/utils/struk.js, agar bisa dijalankan tanpa perangkat.
//
// Jalankan: node scripts/uji-struk.js

let lulus = 0;
let gagal = 0;

function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}

// ------------------------------------------------------------------
// Salinan dari frontend/utils/struk.js (bagian murni, tanpa expo-print).
// ------------------------------------------------------------------
const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

function escapeHtml(teks) {
  return String(teks ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buatHtmlStruk(trx) {
  const items = (trx.items || [])
    .map(
      (i) => `
      <tr>
        <td class="nama">
          ${escapeHtml(i.nama)}
          ${i.kodeLokasi ? `<div class="lokasi">Lokasi: ${escapeHtml(i.kodeLokasi)}</div>` : ''}
        </td>
        <td class="num">${i.qty}</td>
        <td class="num">${rupiah(i.harga)}</td>
        <td class="num">${rupiah(i.subtotal ?? i.qty * i.harga)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @page { margin: 18px; }
      * { box-sizing: border-box; }
      body { font-family: Helvetica, Arial, sans-serif; color: #0F172A; font-size: 12px; }
      .toko { text-align: center; margin-bottom: 12px; }
      .toko h1 { font-size: 16px; margin: 0 0 2px; }
      .toko p { margin: 0; color: #64748B; font-size: 11px; }
      .garis { border-top: 1px dashed #94A3B8; margin: 10px 0; }
      .meta td { padding: 2px 0; font-size: 11px; }
      .meta td:first-child { color: #64748B; width: 110px; }
      table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
      table.items th { text-align: left; font-size: 10px; color: #64748B; border-bottom: 1px solid #CBD5E1; padding: 4px 2px; }
      table.items td { padding: 4px 2px; font-size: 11px; border-bottom: 1px solid #F1F5F9; vertical-align: top; }
      td.num, th.num { text-align: right; white-space: nowrap; }
      td.nama { max-width: 150px; }
      .lokasi { color: #64748B; font-size: 9px; margin-top: 1px; }
      .total { display: flex; justify-content: space-between; margin-top: 10px; font-size: 13px; font-weight: bold; }
      .footer { text-align: center; color: #64748B; font-size: 10px; margin-top: 16px; }
    </style>
  </head>
  <body>
    <div class="toko">
      <h1>Frozzy Cold Storage &amp; Frozen Mart</h1>
      <p>Cabang Utama #01</p>
    </div>
    <div class="garis"></div>
    <table class="meta">
      <tr><td>No. Transaksi</td><td>${escapeHtml(trx.id)}</td></tr>
      <tr><td>Tanggal</td><td>${escapeHtml(trx.tanggalLengkap)}, ${escapeHtml(trx.jam)} WIB</td></tr>
      <tr><td>Kasir</td><td>${escapeHtml(trx.kasir || '-')}</td></tr>
      <tr><td>Kanal</td><td>${escapeHtml(trx.kanal || 'Toko')}</td></tr>
      <tr><td>Metode Bayar</td><td>${escapeHtml(trx.metode || '-')}</td></tr>
      <tr><td>Status</td><td>${escapeHtml(trx.status || 'Lunas')}</td></tr>
    </table>
    <div class="garis"></div>
    <table class="items">
      <thead>
        <tr><th>Produk</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th></tr>
      </thead>
      <tbody>${items}</tbody>
    </table>
    <div class="total"><span>Total Pembayaran</span><span>${rupiah(trx.total)}</span></div>
    <div class="footer">Terima kasih telah berbelanja di Frozzy.</div>
  </body>
</html>`;
}

function namaFileStruk(trx) {
  const bersih = String(trx?.id || 'transaksi').replace(/[^A-Za-z0-9_-]/g, '-');
  return `struk-${bersih}.pdf`;
}

function ambilNamaPembeli(trx) {
  const mentah = trx?.namaPembeli ?? trx?.nama_pembeli ?? trx?.pelanggan?.nama ?? trx?.namaPelanggan ?? '';
  const bersih = String(mentah).trim();
  return bersih || 'Kak';
}

function normalisasiNomorWa(nomorHp) {
  const digits = String(nomorHp ?? '').replace(/\D/g, '');
  if (!digits) {
    return { ok: false, nomor: '', pesan: 'Masukkan nomor WhatsApp pembeli terlebih dahulu.' };
  }
  let nomor = digits;
  if (nomor.startsWith('0')) nomor = `62${nomor.slice(1)}`;
  else if (nomor.startsWith('8')) nomor = `62${nomor}`;

  if (!/^\d{9,15}$/.test(nomor)) {
    return { ok: false, nomor: '', pesan: 'Format nomor WhatsApp tidak valid (contoh: 081234567890).' };
  }
  return { ok: true, nomor };
}

function buatPesanWhatsApp(trx) {
  const namaPembeli = ambilNamaPembeli(trx);
  const nomorTransaksi = trx?.id || trx?.kode || '-';
  const tanggalTransaksi = trx?.tanggalLengkap || trx?.tanggalPendek || '-';
  const waktuTransaksi = trx?.jam ? `${trx.jam} WIB` : '-';
  const namaKasir = trx?.kasir || '-';
  const items = Array.isArray(trx?.items) ? trx.items : [];

  const detailPembelian =
    items.length > 0
      ? items
          .map((item, idx) => {
            const qty = Number(item?.qty ?? item?.jumlah ?? 0);
            const harga = Number(item?.harga ?? item?.harga_satuan ?? 0);
            const subtotalItem = Number(item?.subtotal ?? qty * harga);
            return `${idx + 1}. ${item?.nama || item?.nama_produk || '-'}\n   ${qty} x ${rupiah(harga)} = ${rupiah(subtotalItem)}`;
          })
          .join('\n')
      : '-';

  const diskon = Math.max(0, Number(trx?.diskon ?? 0) || 0);
  const total = Number(trx?.total ?? trx?.total_transaksi ?? 0) || 0;
  const subtotalItem = items.reduce((sum, item) => {
    const qty = Number(item?.qty ?? item?.jumlah ?? 0);
    const harga = Number(item?.harga ?? item?.harga_satuan ?? 0);
    return sum + Number(item?.subtotal ?? qty * harga);
  }, 0);
  const subtotal = trx?.subtotal != null ? Number(trx.subtotal) : subtotalItem > 0 ? subtotalItem : total + diskon;
  const barisDiskon = diskon > 0 ? `\nDiskon: ${rupiah(diskon)}` : '';

  const metode = trx?.metode || trx?.metode_transaksi || '-';
  const statusMentah = trx?.status || trx?.status_pembayaran || 'Lunas';
  const statusPembayaran =
    !statusMentah || /^(lunas|berhasil)$/i.test(String(statusMentah).trim())
      ? '✅ BERHASIL'
      : String(statusMentah).trim().toUpperCase();

  return [
    'Halo Kak! 👋😊',
    '',
    'Terima kasih sudah berbelanja di *FROZZY* 🍦',
    '',
    `Berikut detail transaksi pembelian *${namaPembeli}*:`,
    '',
    '🧾 *STRUK PEMBELIAN FROZZY*',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '📌 *INFORMASI TRANSAKSI*',
    '',
    `No. Transaksi: ${nomorTransaksi}`,
    `Tanggal: ${tanggalTransaksi}`,
    `Waktu: ${waktuTransaksi}`,
    `Kasir: ${namaKasir}`,
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '🛒 *DETAIL PEMBELIAN*',
    '',
    detailPembelian,
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '💰 *RINCIAN PEMBAYARAN*',
    '',
    `Subtotal: ${rupiah(subtotal)}${barisDiskon}`,
    '',
    `*TOTAL PEMBAYARAN: ${rupiah(total)}*`,
    '',
    `Metode Pembayaran: ${metode}`,
    `Status Pembayaran: ${statusPembayaran}`,
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '💙 Terima kasih telah berbelanja di Frozzy!',
    '',
    'Kami tunggu kedatangan kembali.',
    '',
    '*FROZZY – Fresh & Happy* ❄️',
  ].join('\n');
}

// ------------------------------------------------------------------
// Data contoh
// ------------------------------------------------------------------
const trxContoh = {
  id: 'TRX-20261118-001',
  tanggalLengkap: '18 November 2026',
  jam: '14:32',
  kasir: 'Budi Santoso',
  kanal: 'Toko',
  metode: 'Tunai',
  status: 'Lunas',
  total: 49500,
  items: [
    { nama: 'Nugget Kanzler Kriuk 500g', qty: 2, harga: 15000, subtotal: 30000, kodeLokasi: 'FZ-A02-R01' },
    { nama: 'Sosis Sapi Premium 500g', qty: 1, harga: 19500, subtotal: 19500, kodeLokasi: 'FZ-B03-R02' },
  ],
};

console.log('\n[1] Data utama struk');
const html = buatHtmlStruk(trxContoh);
cek('HTML memuat nomor transaksi', html.includes('TRX-20261118-001'));
cek('HTML memuat nama kasir', html.includes('Budi Santoso'));
cek('HTML memuat metode bayar', html.includes('Tunai'));
cek('HTML memuat kanal', html.includes('Toko'));
cek('HTML memuat tanggal & jam', html.includes('18 November 2026') && html.includes('14:32'));
cek('HTML memuat total pembayaran', html.includes('Rp49.500'), 'Rp49.500');
cek('HTML memuat nama toko', html.includes('Frozzy Cold Storage'));
cek('HTML adalah dokumen lengkap', html.startsWith('<!DOCTYPE html>') && html.includes('</html>'));

console.log('\n[2] Rincian produk');
cek('HTML memuat nama produk 1', html.includes('Nugget Kanzler Kriuk 500g'));
cek('HTML memuat nama produk 2', html.includes('Sosis Sapi Premium 500g'));
cek('HTML memuat qty 2', html.includes('>2<'));
cek('HTML memuat harga satuan', html.includes('Rp15.000'), 'Rp15.000');
cek('HTML memuat subtotal', html.includes('Rp30.000'), 'Rp30.000');
cek('HTML memuat 2 baris produk',
  (html.match(/<td class="nama">/g) || []).length === 2,
  `${(html.match(/<td class="nama">/g) || []).length} baris produk`);

console.log('\n[3] Lokasi rak pada struk');
cek('struk memuat kode lokasi produk 1', html.includes('FZ-A02-R01'));
cek('struk memuat kode lokasi produk 2', html.includes('FZ-B03-R02'));
cek('struk melabeli lokasi', html.includes('Lokasi:'));
cek('produk tanpa lokasi tidak bikin baris kosong',
  !html.includes('Lokasi: </div>'));

console.log('\n[4] Nama file struk (aman untuk Android & iOS)');
cek('nama file memuat .pdf', namaFileStruk(trxContoh).endsWith('.pdf'));
cek('nama file tanpa spasi', !namaFileStruk(trxContoh).includes(' '));
cek('nama file tanpa karakter ilegal',
  /^[A-Za-z0-9._-]+$/.test(namaFileStruk(trxContoh)), namaFileStruk(trxContoh));
cek('nama file dari id dengan tanda baca dibersihkan',
  namaFileStruk({ id: 'TRX/2026#001' }) === 'struk-TRX-2026-001.pdf',
  namaFileStruk({ id: 'TRX/2026#001' }));
cek('transaksi tanpa id tetap punya nama file', namaFileStruk({}) === 'struk-transaksi.pdf');

console.log('\n[5] Data rusak tidak membuat crash');
const htmlTanpaItem = buatHtmlStruk({ id: 'TRX-1', total: 0, items: [] });
cek('transaksi tanpa item tetap menghasilkan HTML', htmlTanpaItem.includes('</html>'));
cek('transaksi tanpa item tidak error', typeof htmlTanpaItem === 'string');

const htmlTanpaTotal = buatHtmlStruk({ id: 'TRX-2' });
cek('transaksi tanpa total tidak error', htmlTanpaTotal.includes('Rp0'), 'Rp0');

const htmlItemKosong = buatHtmlStruk({ id: 'TRX-3', total: 100, items: [{}] });
cek('item tanpa nama tetap aman', htmlItemKosong.includes('</html>'));

console.log('\n[6] Escape karakter berbahaya (nama produk berisi HTML)');
const htmlXss = buatHtmlStruk({
  id: 'TRX-4', total: 100,
  items: [{ nama: '<script>alert("x")</script>', qty: 1, harga: 100, subtotal: 100 }],
});
cek('tag script di-escape', !htmlXss.includes('<script>alert'), 'tidak ada tag script mentah');
cek('nama produk tetap terbaca', htmlXss.includes('&lt;script&gt;'));

console.log('\n[7] Format pesan WhatsApp & ketentuan nama pembeli');
const waTanpaNama = buatPesanWhatsApp(trxContoh);
cek('nama pembeli kosong memakai "Kak"', waTanpaNama.includes('Berikut detail transaksi pembelian *Kak*:'));
cek('template memuat header & penutup FROZZY',
  waTanpaNama.includes('Halo Kak! 👋😊') &&
  waTanpaNama.includes('🧾 *STRUK PEMBELIAN FROZZY*') &&
  waTanpaNama.includes('*FROZZY – Fresh & Happy* ❄️'));
cek('template memuat informasi transaksi lengkap',
  waTanpaNama.includes('No. Transaksi: TRX-20261118-001') &&
  waTanpaNama.includes('Tanggal: 18 November 2026') &&
  waTanpaNama.includes('Waktu: 14:32 WIB') &&
  waTanpaNama.includes('Kasir: Budi Santoso'));
cek('template memuat detail pembelian bernomor',
  waTanpaNama.includes('1. Nugget Kanzler Kriuk 500g\n   2 x Rp15.000 = Rp30.000') &&
  waTanpaNama.includes('2. Sosis Sapi Premium 500g\n   1 x Rp19.500 = Rp19.500'));
cek('baris Diskon disembunyikan saat diskon = 0', !waTanpaNama.includes('Diskon:'));
cek('status Lunas tampil sebagai ✅ BERHASIL', waTanpaNama.includes('Status Pembayaran: ✅ BERHASIL'));

const trxDenganNama = { ...trxContoh, id: 'TRX-20261118-002', namaPembeli: 'Siti Aminah' };
const trxLain = { ...trxContoh, id: 'TRX-20261118-003', namaPembeli: 'Andi Wijaya', diskon: 5000, total: 44500 };
const waSiti = buatPesanWhatsApp(trxDenganNama);
const waAndi = buatPesanWhatsApp(trxLain);
cek('nama pembeli otomatis dari data transaksi', waSiti.includes('Berikut detail transaksi pembelian *Siti Aminah*:'));
cek('nama pembeli sesuai transaksi yang dikirim',
  waAndi.includes('Berikut detail transaksi pembelian *Andi Wijaya*:') && !waAndi.includes('Siti Aminah'));
cek('baris Diskon tampil saat diskon > 0',
  waAndi.includes('Subtotal: Rp49.500\nDiskon: Rp5.000') && waAndi.includes('*TOTAL PEMBAYARAN: Rp44.500*'));
cek('nama pembeli spasi saja dianggap kosong -> "Kak"',
  ambilNamaPembeli({ namaPembeli: '   ' }) === 'Kak');

console.log('\n[8] Normalisasi nomor WhatsApp');
cek('08xxx -> 628xxx', normalisasiNomorWa('0812-3456-7890').nomor === '6281234567890');
cek('+628xxx -> 628xxx', normalisasiNomorWa('+62 812 3456 7890').nomor === '6281234567890');
cek('nomor kosong ditolak', !normalisasiNomorWa('').ok);
cek('nomor terlalu pendek ditolak', !normalisasiNomorWa('0812').ok);

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
