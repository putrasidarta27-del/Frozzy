// Penghubung aplikasi ke API transaksi di backend
import { BASE_URL } from './produkService';

// Request JSON biasa (tanpa foto), jadi cukup memakai fetch
async function kirimJson(path, token, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    cache: 'no-store',
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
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

export function ambilSemuaTransaksi(token) {
  return kirimJson('/transaksi', token);
}

export function ambilDetailTransaksi(token, id) {
  return kirimJson(`/transaksi/${id}`, token);
}

// items: [{ id_produk: 3, jumlah: 2 }]
// [DIUBAH - FND-002] kanal opsional: 'Toko' (default) atau 'Online'
export function buatTransaksiDiServer(token, metode, items, kanal = 'Toko', namaPembeli = '') {
  const nama_pembeli = typeof namaPembeli === 'string' ? namaPembeli.trim() || null : null;
  return kirimJson('/transaksi', token, {
    method: 'POST',
    body: JSON.stringify({ metode, items, kanal, nama_pembeli }),
  });
}

export function buatMidtransDiServer(token, metode, items, bank, namaPembeli = '', kanal = 'Toko') {
  const nama_pembeli = typeof namaPembeli === 'string' ? namaPembeli.trim() || null : null;
  return kirimJson('/api/midtrans/create', token, {
    method: 'POST',
    body: JSON.stringify({ metode, items, bank, nama_pembeli, kanal }),
  });
}

export function cekStatusMidtrans(token, orderId) {
  return kirimJson(`/api/midtrans/status/${encodeURIComponent(orderId)}`, token);
}