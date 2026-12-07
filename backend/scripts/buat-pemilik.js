// scripts/buat-pemilik.js
// [DITAMBAHKAN - FND-007] Mekanisme administrasi aman untuk membuat akun Pemilik.
// Registrasi publik hanya membuat akun Pegawai. Akun Pemilik dibuat lewat skrip
// ini (dijalankan langsung di server oleh administrator), atau dengan mempromosikan
// Pegawai lewat endpoint PUT /auth/pengguna/:id/role (dijaga khususPemilik).
//
// Pemakaian:
//   node scripts/buat-pemilik.js <email> <password> [nama]
// Contoh:
//   node scripts/buat-pemilik.js owner@frozzy.id "RahasiaKuat123!" "Pemilik Toko"
//
// Password TIDAK dicetak/di-log.

import 'dotenv/config';
import bcrypt from 'bcrypt';
import { pool } from '../db.js';

const [email, password, nama] = process.argv.slice(2);

if (!email || !password) {
  console.error('Pemakaian: node scripts/buat-pemilik.js <email> <password> [nama]');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password minimal 8 karakter.');
  process.exit(1);
}

const emailBersih = String(email).trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(emailBersih)) {
  console.error('Format email tidak valid.');
  process.exit(1);
}
const namaBersih = (nama || emailBersih.split('@')[0]).trim();

try {
  const [ada] = await pool.query('SELECT id, role FROM users WHERE email = ?', [emailBersih]);
  const passwordHash = await bcrypt.hash(password, 12);

  if (ada.length > 0) {
    // Promosikan akun yang sudah ada menjadi Pemilik
    await pool.query('UPDATE users SET role = ?, password_hash = ? WHERE id = ?', ['Pemilik', passwordHash, ada[0].id]);
    console.log(`Akun ${emailBersih} dipromosikan menjadi Pemilik (id=${ada[0].id}).`);
  } else {
    const [hasil] = await pool.query(
      'INSERT INTO users (nama, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [namaBersih, emailBersih, passwordHash, 'Pemilik']
    );
    console.log(`Akun Pemilik ${emailBersih} dibuat (id=${hasil.insertId}).`);
  }
} catch (e) {
  console.error('Gagal membuat akun Pemilik:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
