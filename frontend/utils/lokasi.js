// utils/lokasi.js
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Aturan format kode lokasi SAMA PERSIS dengan backend (routes/produk.js):
//   FZ-<FREEZER>-<RAK>  -> contoh FZ-A01-R01, FZ-B02-R12
//   FREEZER : 1-6 huruf/angka   (A01, B02, FRZ1)
//   RAK     : huruf R + 1-4 angka (R01, R12)
// Dipakai untuk memvalidasi input di HP sebelum dikirim, supaya pesan salah
// format muncul langsung tanpa menunggu server.

export const POLA_KODE_LOKASI = /^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$/;

// Contoh kode untuk placeholder / teks bantuan
export const CONTOH_KODE_LOKASI = 'FZ-A01-R01';

// Rapikan input: buang spasi dan jadikan huruf besar (" fz-a01-r01 " -> "FZ-A01-R01").
export function rapikanKodeLokasi(nilai) {
  return String(nilai ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function kodeLokasiValid(nilai) {
  return POLA_KODE_LOKASI.test(rapikanKodeLokasi(nilai));
}

// Pecah kode menjadi bagian freezer & rak. Mengembalikan null bila tidak valid.
export function pecahKodeLokasi(nilai) {
  const kode = rapikanKodeLokasi(nilai);
  if (!POLA_KODE_LOKASI.test(kode)) return null;
  const [, namaFreezer, kodeRak] = kode.split('-');
  return { kode_lokasi: kode, nama_freezer: namaFreezer, kode_rak: kodeRak };
}

// Label singkat untuk kartu produk / struk: pakai kode lokasi bila ada,
// kalau belum ada (produk lama) pakai nama lokasi supaya tidak kosong.
export function labelLokasi(produk) {
  if (!produk) return '';
  return produk.kodeLokasi || produk.lokasi || '';
}

// Susun kode lokasi dari pilihan freezer + rak (dipakai form tambah/edit produk).
export function gabungKodeLokasi(freezer, rak) {
  const f = rapikanKodeLokasi(freezer);
  const r = rapikanKodeLokasi(rak);
  if (!f || !r) return '';
  // Terima "R01" maupun "01" untuk bagian rak.
  const rakFinal = /^R[0-9]+$/.test(r) ? r : `R${r}`;
  return `FZ-${f}-${rakFinal}`;
}

// Tebak nama freezer dari kode lokasi ("FZ-A02-R01" -> "A02")
export function freezerDariKode(kode) {
  return pecahKodeLokasi(kode)?.nama_freezer || '';
}

// Pemetaan resmi kategori produk ke kode lokasi penyimpanan (sesuai backend & migration 004)
export const LOKASI_PER_KATEGORI = {
  'Frozen Food': 'FZ-A01-R01',
  Seafood: 'FZ-A02-R01',
  Daging: 'FZ-B01-R01',
  'Dimsum & Pau': 'FZ-B02-R01',
  'Sayuran & Olahan': 'FZ-B03-R01',
};

export function lokasiUntukKategori(namaKategori) {
  return LOKASI_PER_KATEGORI[String(namaKategori ?? '').trim()] || '';
}
