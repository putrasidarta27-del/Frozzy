// utils/struk.js
// [DITAMBAHKAN - FND-004] Pembuatan struk PDF + berbagi lewat native share sheet
// (termasuk WhatsApp bila terpasang di perangkat). Tidak memakai WhatsApp Business API.
//
// Struk memuat: nomor transaksi, tanggal, produk, jumlah, harga satuan, total,
// metode pembayaran, dan nama kasir.

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

function escapeHtml(teks) {
  return String(teks ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Bangun HTML struk dari objek transaksi (bentuk dari TransaksiContext).
export function buatHtmlStruk(trx) {
  const items = (trx.items || [])
    .map(
      (i) => `
      <tr>
        <td class="nama">${escapeHtml(i.nama)}</td>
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
      table.items td { padding: 4px 2px; font-size: 11px; border-bottom: 1px solid #F1F5F9; }
      td.num, th.num { text-align: right; }
      td.nama { max-width: 150px; }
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

// Buat PDF lalu buka share sheet native. Mengembalikan { ok, uri, dibagikan }.
export async function bagikanStrukPdf(trx) {
  const html = buatHtmlStruk(trx);
  const { uri } = await Print.printToFileAsync({ html });

  const tersedia = await Sharing.isAvailableAsync();
  if (!tersedia) {
    return { ok: true, uri, dibagikan: false, pesan: 'Perangkat ini tidak mendukung berbagi file.' };
  }

  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `Bagikan struk ${trx.id}`,
    UTI: 'com.adobe.pdf',
  });
  return { ok: true, uri, dibagikan: true };
}

// Cetak / simpan struk menjadi PDF lewat dialog print sistem.
export async function cetakStruk(trx) {
  const html = buatHtmlStruk(trx);
  await Print.printAsync({ html });
  return { ok: true };
}
