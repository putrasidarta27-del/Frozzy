// scripts/uji-migration-002.js
// [DITAMBAHKAN - Fitur Lokasi Penyimpanan Produk]
// Menguji migration 002 (lokasi produk) pada SALINAN database.
//
// Yang diuji:
//   1. Migration 002 bisa dijalankan pada database kosong (buat lokasi)
//   2. Migration 002 idempotent (dijalankan 2x -> hasil sama, error 0)
//   3. Data lokasi lama di-backfill jadi kode FZ-<FREEZER>-R01
//   4. Rollback 002 mengembalikan struktur ke semula, data tetap utuh
//   5. Rollback 002 idempotent
//   6. Database asli TIDAK tersentuh oleh pengujian ini
//
// Jalankan: node scripts/uji-migration-002.js

import 'dotenv/config';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mig = path.join(__dirname, '..', 'migrations', '002_lokasi_produk.sql');
const rollback = path.join(__dirname, '..', 'migrations', '002_lokasi_produk_rollback.sql');

let lulus = 0;
let gagal = 0;
function cek(nama, kondisi, detail = '') {
  if (kondisi) { lulus += 1; console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`); }
  else { gagal += 1; console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`); }
}

const host = process.env.DB_HOST || 'localhost';
const user = process.env.DB_USER || 'root';
const pass = process.env.DB_PASSWORD || '';
const namaAsli = process.env.DB_NAME || 'db_frozzy';
const namaSalinan = 'db_frozzy_uji_mig002';

const cfg = { host, user, password: pass, multipleStatements: true };
const sqlMig = fs.readFileSync(mig, 'utf8');
const sqlRollback = fs.readFileSync(rollback, 'utf8');
// Ganti nama database di dalam file SQL ke nama salinan.
const pakaiSalinan = (sql) => sql.replace(/USE\s+`db_frozzy`;/i, `USE \`${namaSalinan}\`;`);

const admin = await mysql.createConnection(cfg);
try {
  // ------------------------------------------------------------
  console.log('\n[1] Menyiapkan salinan database');
  // ------------------------------------------------------------
  await admin.query(`DROP DATABASE IF EXISTS \`${namaSalinan}\``);
  await admin.query(
    `CREATE DATABASE \`${namaSalinan}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  // Salinan berisi tabel `lokasi` dengan data lama (tanpa kolom baru),
  // meniru kondisi sebelum migration 002.
  await admin.query(
    `CREATE TABLE \`${namaSalinan}\`.lokasi (
       id_lokasi int(11) NOT NULL AUTO_INCREMENT,
       nama_lokasi varchar(25) NOT NULL,
       PRIMARY KEY (id_lokasi)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );
  await admin.query(
    `INSERT INTO \`${namaSalinan}\`.lokasi (id_lokasi, nama_lokasi) VALUES
       (1, 'Freezer Zone A-02'),
       (2, 'Chiller B-03 (Depan)'),
       (3, 'Tanpa Angka')`
  );
  cek('salinan dibuat dengan 3 baris lokasi', true, namaSalinan);

  const salinan = await mysql.createConnection({ ...cfg, database: namaSalinan });

  const kolomLokasi = async () => {
    const [r] = await salinan.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA=? AND TABLE_NAME='lokasi' ORDER BY ORDINAL_POSITION`,
      [namaSalinan]
    );
    return r.map((c) => c.COLUMN_NAME);
  };

  // ------------------------------------------------------------
  console.log('\n[2] Menjalankan migration 002');
  // ------------------------------------------------------------
  await salinan.query(pakaiSalinan(sqlMig));
  const cols = await kolomLokasi();
  cek('kolom kode_lokasi dibuat', cols.includes('kode_lokasi'), cols.join(', '));
  cek('kolom nama_freezer dibuat', cols.includes('nama_freezer'));
  cek('kolom kode_rak dibuat', cols.includes('kode_rak'));
  cek('kolom keterangan dibuat', cols.includes('keterangan'));
  cek('kolom dibuat_pada dibuat', cols.includes('dibuat_pada'));

  const [idx] = await salinan.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA=? AND TABLE_NAME='lokasi'`,
    [namaSalinan]
  );
  const namaIdx = idx.map((i) => i.INDEX_NAME);
  cek('unique key uq_lokasi_kode dibuat', namaIdx.includes('uq_lokasi_kode'), namaIdx.join(', '));
  cek('indeks idx_lokasi_freezer dibuat', namaIdx.includes('idx_lokasi_freezer'));

  // ------------------------------------------------------------
  console.log('\n[3] Backfill data lokasi lama');
  // ------------------------------------------------------------
  const [baris] = await salinan.query('SELECT id_lokasi, nama_lokasi, kode_lokasi, nama_freezer, kode_rak FROM lokasi ORDER BY id_lokasi');
  cek('"Freezer Zone A-02" -> FZ-A02-R01',
    baris[0].kode_lokasi === 'FZ-A02-R01' && baris[0].nama_freezer === 'A02',
    `${baris[0].kode_lokasi} / ${baris[0].nama_freezer}`);
  cek('"Chiller B-03 (Depan)" -> FZ-B03-R01',
    baris[1].kode_lokasi === 'FZ-B03-R01' && baris[1].nama_freezer === 'B03',
    `${baris[1].kode_lokasi} / ${baris[1].nama_freezer}`);
  cek('lokasi tanpa pola huruf+angka dibiarkan kosong',
    baris[2].kode_lokasi === null, String(baris[2].kode_lokasi));
  cek('nama_lokasi lama tidak diubah',
    baris[0].nama_lokasi === 'Freezer Zone A-02' && baris[1].nama_lokasi === 'Chiller B-03 (Depan)');

  // [DITAMBAHKAN - Perbaikan] Lokasi tanpa pola huruf+angka tidak boleh
  // menghasilkan kode tidak valid (mis. "FZ--R01") karena itu melanggar
  // CHECK constraint. REGEXP_SUBSTR mengembalikan string KOSONG (bukan NULL)
  // untuk nama seperti "Tanpa Angka", jadi syaratnya harus <> '' juga.
  const kodeTidakValid = baris.filter((b) => b.kode_lokasi && !/^FZ-[A-Z0-9]{1,6}-R[0-9]{1,4}$/.test(b.kode_lokasi));
  cek('tidak ada kode lokasi yang formatnya tidak valid', kodeTidakValid.length === 0,
    kodeTidakValid.map((b) => b.kode_lokasi).join(', ') || 'semua valid');

  // ------------------------------------------------------------
  console.log('\n[4] Migration 002 idempotent (dijalankan 2x)');
  // ------------------------------------------------------------
  let errorMigration = null;
  try {
    await salinan.query(pakaiSalinan(sqlMig));
  } catch (e) {
    errorMigration = e.message;
  }
  cek('migration kedua kali tidak error', !errorMigration, errorMigration || 'OK');
  const [baris2] = await salinan.query('SELECT id_lokasi, kode_lokasi FROM lokasi ORDER BY id_lokasi');
  cek('data tetap sama setelah migration kedua',
    baris2[0].kode_lokasi === 'FZ-A02-R01' && baris2[1].kode_lokasi === 'FZ-B03-R01');

  // ------------------------------------------------------------
  console.log('\n[5] Rollback 002');
  // ------------------------------------------------------------
  await salinan.query(pakaiSalinan(sqlRollback));
  const colsRollback = await kolomLokasi();
  cek('kolom kode_lokasi hilang', !colsRollback.includes('kode_lokasi'), colsRollback.join(', '));
  cek('kolom nama_freezer hilang', !colsRollback.includes('nama_freezer'));
  cek('kolom kode_rak hilang', !colsRollback.includes('kode_rak'));
  cek('kolom keterangan hilang', !colsRollback.includes('keterangan'));
  cek('kolom dibuat_pada hilang', !colsRollback.includes('dibuat_pada'));
  cek('kolom asli id_lokasi & nama_lokasi tetap ada',
    colsRollback.includes('id_lokasi') && colsRollback.includes('nama_lokasi'));

  const [idxRb] = await salinan.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA=? AND TABLE_NAME='lokasi'`,
    [namaSalinan]
  );
  cek('indeks tambahan hilang', !idxRb.map((i) => i.INDEX_NAME).includes('uq_lokasi_kode'),
    idxRb.map((i) => i.INDEX_NAME).join(', '));

  const [barisRb] = await salinan.query('SELECT id_lokasi, nama_lokasi FROM lokasi ORDER BY id_lokasi');
  cek('data lokasi tetap utuh setelah rollback', barisRb.length === 3, `${barisRb.length} baris`);
  cek('nama_lokasi tetap utuh setelah rollback',
    barisRb[0].nama_lokasi === 'Freezer Zone A-02' && barisRb[2].nama_lokasi === 'Tanpa Angka');

  // ------------------------------------------------------------
  console.log('\n[6] Rollback 002 idempotent');
  // ------------------------------------------------------------
  let errorRb = null;
  try {
    await salinan.query(pakaiSalinan(sqlRollback));
  } catch (e) {
    errorRb = e.message;
  }
  cek('rollback kedua kali tidak error', !errorRb, errorRb || 'OK');

  await salinan.end();
} finally {
  await admin.query(`DROP DATABASE IF EXISTS \`${namaSalinan}\``);
  await admin.end();
}
cek('salinan dibuang', true);

// ------------------------------------------------------------
// 7. Database asli tidak boleh tersentuh
// ------------------------------------------------------------
console.log('\n[7] Database asli tetap utuh');
const asli = await mysql.createConnection({ ...cfg, database: namaAsli });
const [kolomAsli] = await asli.query(
  `SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=? AND TABLE_NAME='lokasi' ORDER BY ORDINAL_POSITION`,
  [namaAsli]
);
const namaKolom = kolomAsli.map((c) => c.COLUMN_NAME);
cek('DB asli masih punya kolom migration 002',
  namaKolom.includes('kode_lokasi') && namaKolom.includes('nama_freezer'), namaKolom.join(', '));
const [jml] = await asli.query('SELECT COUNT(*) c FROM lokasi');
cek('DB asli masih punya data lokasi', jml[0].c > 0, `${jml[0].c} baris`);
await asli.end();

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
