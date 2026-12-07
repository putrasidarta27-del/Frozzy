// Penghubung aplikasi ke API barang masuk (restock) di backend.
import { BASE_URL } from './produkService';

async function kirimJson(path, token, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.pesan || 'Request gagal');
  }
  return data;
}

// Daftar produk + stok saat ini untuk form restock (boleh Pegawai maupun Pemilik)
export function ambilProdukUntukRestock(token) {
  return kirimJson('/barang-masuk/produk', token);
}

// Catat barang masuk (khusus Pemilik)
export function catatBarangMasuk(token, { id_produk, jumlah_masuk, keterangan, tgl_masuk }) {
  return kirimJson('/barang-masuk', token, {
    method: 'POST',
    body: JSON.stringify({ id_produk, jumlah_masuk, keterangan, tgl_masuk }),
  });
}

// Riwayat barang masuk (khusus Pemilik)
export function ambilRiwayatBarangMasuk(token, limit = 100) {
  return kirimJson(`/barang-masuk?limit=${limit}`, token);
}
