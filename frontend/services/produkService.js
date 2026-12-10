// Penghubung aplikasi ke API produk di backend
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL;

// [DIUBAH] Memakai XMLHttpRequest supaya upload foto (FormData) didukung di Expo Go.
// Content-Type TIDAK diatur manual agar FormData mendapat boundary otomatis.
function kirim(path, token, options = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method || 'GET', `${BASE_URL}${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    // [DITAMBAHKAN] header tambahan (mis. Content-Type JSON untuk PUT lokasi)
    Object.entries(options.headers || {}).forEach(([nama, nilai]) => {
      xhr.setRequestHeader(nama, nilai);
    });
    xhr.timeout = 30000;

    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data?.pesan || 'Request gagal'));
      }
    };
    xhr.onerror = () => reject(new Error('Tidak bisa terhubung ke server'));
    xhr.ontimeout = () => reject(new Error('Server terlalu lama merespons'));

    xhr.send(options.body || null);
  });
}

function buatFormData(data, fotoUri) {
  const form = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined && value !== null) form.append(key, String(value));
  });
  if (fotoUri) {
    const png = fotoUri.toLowerCase().endsWith('.png');
    form.append('foto', {
      uri: fotoUri,
      name: png ? 'foto.png' : 'foto.jpg',
      type: png ? 'image/png' : 'image/jpeg',
    });
  }
  return form;
}

export function ambilSemuaProduk(token) {
  return kirim('/produk', token);
}

export function cariProdukDenganBarcode(token, barcode) {
  return kirim(`/produk/barcode/${encodeURIComponent(String(barcode).trim())}`, token);
}

export function ambilSemuaKategori(token) {
  return kirim('/produk/kategori', token);
}

export function tambahProdukKeServer(token, data, fotoUri) {
  return kirim('/produk', token, { method: 'POST', body: buatFormData(data, fotoUri) });
}

export function ubahProdukDiServer(token, id, data, fotoUri) {
  return kirim(`/produk/${id}`, token, { method: 'PUT', body: buatFormData(data, fotoUri) });
}

export function hapusProdukDiServer(token, id) {
  return kirim(`/produk/${id}`, token, { method: 'DELETE' });
}

// ============================================================
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Endpoint lokasi di backend (routes/produk.js):
//   GET  /produk/lokasi                -> semua lokasi (+ jumlah produk)
//   GET  /produk/lokasi/freezer        -> daftar freezer untuk filter
//   GET  /produk/lokasi/cari?kode=...  -> cari lokasi dari (sebagian) kode
//   PUT  /produk/:id/lokasi            -> ubah kode lokasi produk (khusus Pemilik)
// ============================================================

export function ambilSemuaLokasi(token) {
  return kirim('/produk/lokasi', token);
}

export function ambilDaftarFreezer(token) {
  return kirim('/produk/lokasi/freezer', token);
}

export function cariLokasi(token, kode) {
  return kirim(`/produk/lokasi/cari?kode=${encodeURIComponent(kode)}`, token);
}

// Ubah kode lokasi satu produk. Dikirim sebagai JSON karena tanpa foto.
export function ubahLokasiProdukDiServer(token, id, kodeLokasi) {
  return kirim(`/produk/${id}/lokasi`, token, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kode_lokasi: kodeLokasi }),
  });
}