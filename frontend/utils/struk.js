// utils/struk.js
// [DITAMBAHKAN - FND-004] Pembuatan struk PDF + berbagi lewat native share sheet
// (termasuk WhatsApp bila terpasang di perangkat). Tidak memakai WhatsApp Business API.
//
// Struk memuat: nomor transaksi, tanggal, produk, jumlah, harga satuan, total,
// metode pembayaran, dan nama kasir.
//
// Catatan Android & iOS (SDK 58):
//   - expo-print  : Print.printToFileAsync({ html }) -> file PDF di cache.
//   - expo-sharing: Sharing.isAvailableAsync() & Sharing.shareAsync(uri, opsi).
//     Opsi mimeType dipakai Android, UTI dipakai iOS.
//     Berbagi file LOKAL tidak didukung di web (lihat dokumentasi Expo).
//
// [DIUBAH - Fitur Share Struk] Semua fungsi di bawah sekarang:
//   - tidak pernah melempar error ke layar tanpa pesan yang bisa dibaca,
//   - mengembalikan { ok, uri, dibagikan, pesan } yang seragam,
//   - memakai opsi share yang valid untuk kedua platform (UTI & mimeType).

import { Platform, Linking } from 'react-native';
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
      ${trx?.namaPembeli ? `<tr><td>Pembeli</td><td>${escapeHtml(trx.namaPembeli)}</td></tr>` : ''}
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

// Nama file PDF yang enak dibaca: struk-TRX-20261118-001.pdf
function namaFileStruk(trx) {
  const bersih = String(trx?.id || 'transaksi').replace(/[^A-Za-z0-9_-]/g, '-');
  return `struk-${bersih}.pdf`;
}

// Berbagi tidak tersedia di web untuk file lokal (dokumentasi Expo).
export async function bisaBagikanStruk() {
  if (Platform.OS === 'web') return false;
  return Sharing.isAvailableAsync();
}

// Buat PDF lalu buka share sheet native. Mengembalikan { ok, uri, dibagikan, pesan }.
// Tidak melempar error: kegagalan dikembalikan sebagai pesan agar layar bisa
// menampilkannya lewat Alert tanpa perlu try/catch tambahan.
export async function bagikanStrukPdf(trx) {
  if (!trx) {
    return { ok: false, dibagikan: false, uri: null, pesan: 'Data transaksi tidak ditemukan.' };
  }

  // Web: berbagi file lokal tidak didukung, jadi buat PDF saja (dialog print browser).
  if (Platform.OS === 'web') {
    try {
      const { uri } = await Print.printToFileAsync({ html: buatHtmlStruk(trx) });
      return {
        ok: true,
        uri,
        dibagikan: false,
        pesan: 'Berbagi file belum tersedia di browser. Struk disimpan sebagai PDF.',
      };
    } catch (e) {
      return { ok: false, dibagikan: false, uri: null, pesan: pesanError(e) };
    }
  }

  const bisa = await Sharing.isAvailableAsync();
  if (!bisa) {
    return {
      ok: false,
      uri: null,
      dibagikan: false,
      pesan: 'Perangkat ini tidak mendukung berbagi file.',
    };
  }

  try {
    const { uri } = await Print.printToFileAsync({ html: buatHtmlStruk(trx) });
    await Sharing.shareAsync(uri, {
      // Android memakai mimeType, iOS memakai UTI. Keduanya dipasang agar
      // share sheet menampilkan aplikasi yang tepat di dua platform.
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: `Bagikan struk ${trx.id || ''}`.trim(),
    });
    return { ok: true, uri, dibagikan: true, namaFile: namaFileStruk(trx) };
  } catch (e) {
    // Pengguna menutup share sheet bukan kegagalan nyata.
    if (/cancel|dismiss/i.test(e?.message || '')) {
      return { ok: true, uri: null, dibagikan: false, pesan: 'Berbagi struk dibatalkan.' };
    }
    return { ok: false, uri: null, dibagikan: false, pesan: pesanError(e) };
  }
}

// Cetak / simpan struk menjadi PDF lewat dialog print sistem.
export async function cetakStruk(trx) {
  if (!trx) {
    return { ok: false, pesan: 'Data transaksi tidak ditemukan.' };
  }
  try {
    await Print.printAsync({ html: buatHtmlStruk(trx) });
    return { ok: true };
  } catch (e) {
    // Di iOS menutup dialog print menolak promise; itu bukan error.
    if (/cancel|dismiss/i.test(e?.message || '')) return { ok: true, dibatalkan: true };
    return { ok: false, pesan: pesanError(e) };
  }
}

// Ambil nama pembeli otomatis dari data transaksi; jika kosong gunakan "Kak".
export function ambilNamaPembeli(trx) {
  const mentah = trx?.namaPembeli ?? trx?.nama_pembeli ?? trx?.pelanggan?.nama ?? trx?.namaPelanggan ?? '';
  const bersih = String(mentah).trim();
  return bersih || 'Kak';
}

// Normalisasi nomor WhatsApp pembeli (08xxx / +628xxx / 628xxx -> 628xxx).
export function normalisasiNomorWa(nomorHp) {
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

// Bangun pesan teks struk WhatsApp sesuai template baku Frozzy.
export function buatPesanWhatsApp(trx) {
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

// Buka WhatsApp ke nomor pembeli dengan pesan struk transaksi terpilih.
export async function kirimStrukWhatsApp(trx, nomorHp) {
  if (!trx) {
    return { ok: false, pesan: 'Data transaksi tidak ditemukan.' };
  }
  const hasilNomor = normalisasiNomorWa(nomorHp);
  if (!hasilNomor.ok) {
    return { ok: false, pesan: hasilNomor.pesan };
  }

  const pesanTeks = buatPesanWhatsApp(trx);
  const url = `https://wa.me/${hasilNomor.nomor}?text=${encodeURIComponent(pesanTeks)}`;

  try {
    await Linking.openURL(url);
    return { ok: true, url, pesanTeks };
  } catch (e) {
    return {
      ok: false,
      pesan: e?.message || 'Tidak dapat membuka WhatsApp di perangkat ini.',
    };
  }
}

// Ubah error teknis jadi kalimat yang bisa dibaca pengguna.
function pesanError(e) {
  if (Platform.OS === 'web') return 'Struk belum bisa dibuat di browser.';
  return e?.message || 'Terjadi kesalahan saat membuat PDF struk. Silakan coba lagi.';
}
