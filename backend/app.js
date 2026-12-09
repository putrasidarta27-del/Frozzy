import express from 'express';
import cors from 'cors';
import path from 'path'; // [DITAMBAHKAN]
import { fileURLToPath } from 'url'; // [DITAMBAHKAN]
import authRoutes from './routes/auth.js';
import produkRoutes from './routes/produk.js'; // [DITAMBAHKAN]
import transaksiRoutes from './routes/transaksi.js'; // [DITAMBAHKAN]
import notificationRoutes from './routes/notification.js'; // [DITAMBAHKAN]
import midtransRoutes from './routes/midtrans.js';
import barangMasukRoutes from './routes/barangMasuk.js'; // [DITAMBAHKAN - FND-005]
import laporanRoutes from './routes/laporan.js'; // [DITAMBAHKAN - FND-003]

const app = express();

// Middleware Global
app.use(cors());
app.use(express.json());

// [DITAMBAHKAN] Foto produk bisa dibuka lewat http://IP:3000/uploads/namafile.jpg
app.use(
  '/uploads',
  express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), 'uploads'))
);

// Endpoint Tes Utama
app.get('/', (req, res) => {
  res.json({ pesan: 'API Backend Frozzy Berjalan dengan Baik!' });
});

// Pendaftaran Rute Autentikasi
app.use('/auth', authRoutes);

// [DITAMBAHKAN] Rute produk
app.use('/produk', produkRoutes);
app.use('/transaksi', transaksiRoutes); // [DITAMBAHKAN]
app.use('/notifications', notificationRoutes); // [DITAMBAHKAN]
app.use('/api/midtrans', midtransRoutes);
app.use('/barang-masuk', barangMasukRoutes); // [DITAMBAHKAN - FND-005] restock
app.use('/laporan', laporanRoutes); // [DITAMBAHKAN - FND-003] laporan penjualan

// Penanganan error terpusat: pesan jelas untuk pengguna, detail teknis hanya di log server.
app.use((err, req, res, next) => {
  console.error('[API ERROR]', req.method, req.originalUrl, err?.message);
  const status = err?.status || Number(err?.httpStatusCode) || err?.httpCode || (err?.http_code === '406' ? 406 : 500);
  if (res.headersSent) return next(err);
  res.status(status).json({
    pesan: err?.status ? err.message : 'Terjadi kesalahan pada server. Silakan coba lagi.',
  });
});

export default app;