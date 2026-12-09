import 'dotenv/config';
import app from './app.js';
import { cekKoneksiDatabase } from './db.js';
import { sinkronLokasiKategori } from './routes/produk.js';

const PORT = Number(process.env.PORT || 3000);

try {
  // Uji koneksi database sebelum server dinyalakan
  await cekKoneksiDatabase();
  await sinkronLokasiKategori();
  
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Frozzy berjalan pada port ${PORT}`);
  });
} catch (e) {
  console.error('Server gagal dimulai:', e.message);
  process.exit(1);
}