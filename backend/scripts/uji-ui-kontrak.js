// scripts/uji-ui-kontrak.js
// Menguji kontrak JSON yang dipakai langsung oleh layar frontend:
//   app/(app)/barang-masuk.js  -> /barang-masuk/produk, POST /barang-masuk, GET /barang-masuk
//   app/(app)/laporan.js       -> /laporan/harian, /laporan/mingguan
// Memakai request HTTP nyata ke server yang berjalan.

const BASE = process.env.UJI_BASE_URL || 'http://localhost:3000';

let lulus = 0;
let gagal = 0;
function ok(nama, kondisi, info = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${info ? ` -> ${info}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${info ? ` -> ${info}` : ''}`); }
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

async function main() {
  console.log(`\n=== Uji kontrak JSON layar frontend (${BASE}) ===\n`);

  // 1. Login sebagai Pemilik yang sudah ada (dibuat oleh uji sebelumnya: uji-endpoint memakai akun uji).
  //    Gunakan kredensial akun uji Pemilik dari skrip buat-pemilik bila tersedia.
  const emailPemilik = process.env.UJI_PEMILIK_EMAIL;
  const passPemilik = process.env.UJI_PEMILIK_PASS;

  let token = null;
  if (emailPemilik && passPemilik) {
    const login = await api('/auth/login', { method: 'POST', body: { email: emailPemilik, password: passPemilik } });
    ok('login Pemilik', login.status === 200 && login.data?.token, `HTTP ${login.status}`);
    token = login.data?.token;
  }

  if (!token) {
    console.log('  (UJI_PEMILIK_EMAIL / UJI_PEMILIK_PASS tidak diset, memakai akun Pegawai baru)');
    const email = `kontrak_${Date.now()}@frozzy.id`;
    const reg = await api('/auth/register', { method: 'POST', body: { nama: 'Kontrak Uji', email, password: 'password123' } });
    ok('register Pegawai', reg.status === 201, `HTTP ${reg.status}`);
    const login = await api('/auth/login', { method: 'POST', body: { email, password: 'password123' } });
    token = login.data?.token;
    ok('login Pegawai', login.status === 200 && !!token, `HTTP ${login.status}`);
  }

  // 2. Kontrak GET /barang-masuk/produk (dipakai layar barang-masuk, tab Catat Baru)
  const produk = await api('/barang-masuk/produk', { token });
  ok('GET /barang-masuk/produk -> 200', produk.status === 200, `HTTP ${produk.status}`);
  const p = Array.isArray(produk.data) ? produk.data[0] : null;
  ok('  item punya field yang dipakai UI',
    !!p && 'id_produk' in p && 'nama_produk' in p && 'stok_terakhir' in p && 'barcode' in p,
    p ? `id=${p.id_produk} nama=${p.nama_produk} stok=${p.stok_terakhir}` : 'kosong');

  // 3. Kontrak POST /barang-masuk.
  //    Bila akun ini Pemilik -> harus 201. Bila Pegawai -> harus 403 (guard backend).
  if (p) {
    const jml = 3;
    const post = await api('/barang-masuk', {
      method: 'POST', token, body: { id_produk: p.id_produk, jumlah_masuk: jml, keterangan: 'uji kontrak UI' },
    });
    const statusValid = post.status === 201 || post.status === 403;
    ok('POST /barang-masuk -> 201 (Pemilik) atau 403 (Pegawai)', statusValid, `HTTP ${post.status}`);

    if (post.status === 201) {
      ok('  field respons sesuai UI (stok_sebelum/sesudah/nama_produk)',
        post.data?.stok_sebelum === p.stok_terakhir && post.data?.stok_sesudah === p.stok_terakhir + jml &&
        typeof post.data?.nama_produk === 'string',
        `${post.data?.stok_sebelum} -> ${post.data?.stok_sesudah}`);

      // 4. Kontrak GET /barang-masuk (tab Riwayat)
      const riw = await api('/barang-masuk?limit=100', { token });
      ok('GET /barang-masuk -> 200', riw.status === 200, `HTTP ${riw.status}`);
      const r = Array.isArray(riw.data) ? riw.data[0] : null;
      ok('  entri riwayat punya field UI (nama_produk/jumlah_masuk/tgl_masuk/petugas)',
        !!r && 'nama_produk' in r && 'jumlah_masuk' in r && 'tgl_masuk' in r && 'petugas' in r && 'stok_sebelum' in r && 'stok_sesudah' in r,
        r ? `terbaru: ${r.nama_produk} +${r.jumlah_masuk}` : 'kosong');
    }
  }

  // 5. Kontrak GET /laporan/harian & /laporan/mingguan (layar laporan)
  const harian = await api('/laporan/harian', { token });
  const harianOk = harian.status === 200 || harian.status === 403;
  ok('GET /laporan/harian -> 200 (Pemilik) atau 403 (Pegawai)', harianOk, `HTTP ${harian.status}`);
  if (harian.status === 200) {
    const d = harian.data;
    ok('  field laporan harian lengkap untuk UI',
      typeof d.omzet === 'number' && typeof d.jumlah_transaksi === 'number' &&
      typeof d.jumlah_produk === 'number' && Array.isArray(d.transaksi) && Array.isArray(d.produk_terjual),
      `omzet=${d.omzet} trx=${d.jumlah_transaksi} produk=${d.jumlah_produk}`);
    const trx = d.transaksi[0];
    if (trx) {
      ok('  baris transaksi punya field UI (metode_transaksi/kanal/jumlah_item/kasir/total_transaksi)',
        'metode_transaksi' in trx && 'kanal' in trx && 'jumlah_item' in trx && 'kasir' in trx && 'total_transaksi' in trx,
        `contoh: ${trx.metode_transaksi}/${trx.kanal}/${trx.jumlah_item} item oleh ${trx.kasir}`);
    } else {
      console.log('  (tidak ada transaksi Lunas hari ini untuk memeriksa baris)');
    }
  }

  const mingguan = await api('/laporan/mingguan', { token });
  const mingguanOk = mingguan.status === 200 || mingguan.status === 403;
  ok('GET /laporan/mingguan -> 200 (Pemilik) atau 403 (Pegawai)', mingguanOk, `HTTP ${mingguan.status}`);
  if (mingguan.status === 200) {
    const d = mingguan.data;
    ok('  ringkasan_harian tepat 7 baris (grafik UI)',
      Array.isArray(d.ringkasan_harian) && d.ringkasan_harian.length === 7,
      `${(d.ringkasan_harian || []).length} baris`);
    ok('  tiap baris harian punya {tanggal, omzet, jumlah_transaksi}',
      (d.ringkasan_harian || []).every((x) => 'tanggal' in x && 'omzet' in x && 'jumlah_transaksi' in x));
  }

  console.log(`\n=== HASIL: ${lulus} lulus, ${gagal} gagal ===\n`);
  process.exitCode = gagal === 0 ? 0 : 1;
}

main().catch((e) => { console.error('Uji error:', e.message); process.exitCode = 1; });
