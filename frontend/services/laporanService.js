// Penghubung aplikasi ke API laporan penjualan di backend (khusus Pemilik).
import { BASE_URL } from './produkService';

async function kirimJson(path, token) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.pesan || 'Request gagal');
  }
  return data;
}

export function ambilLaporanHarian(token, tanggal) {
  const q = tanggal ? `?tanggal=${encodeURIComponent(tanggal)}` : '';
  return kirimJson(`/laporan/harian${q}`, token);
}

export function ambilLaporanMingguan(token, tanggal) {
  const q = tanggal ? `?tanggal=${encodeURIComponent(tanggal)}` : '';
  return kirimJson(`/laporan/mingguan${q}`, token);
}

export function ambilLaporanRentang(token, dari, sampai) {
  return kirimJson(`/laporan/rentang?dari=${encodeURIComponent(dari)}&sampai=${encodeURIComponent(sampai)}`, token);
}

export function urlLaporanExcel(jenis, dari, sampai, tanggal) {
  const params = [`jenis=${encodeURIComponent(jenis)}`];
  if (tanggal) params.push(`tanggal=${encodeURIComponent(tanggal)}`);
  if (dari) params.push(`dari=${encodeURIComponent(dari)}`);
  if (sampai) params.push(`sampai=${encodeURIComponent(sampai)}`);
  return `${BASE_URL}/laporan/export-xlsx?${params.join('&')}`;
}
