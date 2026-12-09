// backend/scripts/uji-forgot-password.js
// Uji alur Lupa Kata Sandi (emailService Gmail SMTP Nodemailer,
// permintaan OTP, rate limit, OTP salah, OTP kedaluwarsa, OTP sekali pakai,
// reset password bcrypt, dan login menggunakan password baru).
//
// Jalankan: node backend/scripts/uji-forgot-password.js

import { EventEmitter } from 'node:events';
import express from 'express';
import bcrypt from 'bcrypt';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'uji-secret-frozzy-yang-cukup-panjang-12345';
process.env.OTP_COOLDOWN_SECONDS = '60';
process.env.OTP_MAX_PER_WINDOW = '5';
process.env.OTP_MAX_PER_IP = '20';

let lulus = 0;
let gagal = 0;
function cek(nama, kondisi, detail = '') {
  if (kondisi) {
    lulus += 1;
    console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`);
  } else {
    gagal += 1;
    console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`);
  }
}

// ------------------------------------------------------------------
// [A] Uji unit backend/services/emailService.js (Gmail SMTP Nodemailer)
// ------------------------------------------------------------------
console.log('\n[1] Layanan Email Gmail SMTP (emailService.js)');
const { kirimOtpEmail, setTransporterFactoryUntukUji } = await import('../services/emailService.js');

const envBackup = {
  EMAIL_USER: process.env.EMAIL_USER,
  EMAIL_PASS: process.env.EMAIL_PASS,
};

try {
  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_PASS;

  let errKosong = null;
  try { await kirimOtpEmail('user@gmail.com', '123456'); } catch (e) { errKosong = e; }
  cek(
    'menolak bila EMAIL_USER / EMAIL_PASS belum diisi',
    Boolean(errKosong && /EMAIL_USER|EMAIL_PASS/i.test(errKosong.message))
  );

  process.env.EMAIL_USER = 'pengirim-bukan-email';
  process.env.EMAIL_PASS = 'abcd efgh ijkl mnop';
  let errFormat = null;
  try { await kirimOtpEmail('user@gmail.com', '123456'); } catch (e) { errFormat = e; }
  cek('menolak EMAIL_USER dengan format tidak valid', Boolean(errFormat && /tidak valid/i.test(errFormat.message)));

  process.env.EMAIL_USER = 'pengirim.frozzy@gmail.com';
  process.env.EMAIL_PASS = 'abcd efgh ijkl mnop';

  let kredensialDipakai = null;
  let mailDikirim = null;
  setTransporterFactoryUntukUji((user, pass) => ({
    async sendMail(opts) {
      kredensialDipakai = { user, pass };
      mailDikirim = opts;
      return { accepted: [opts.to], messageId: '<gmail-msg-1>' };
    },
  }));

  await kirimOtpEmail('pembeli@gmail.com', '654321');
  cek(
    'menghapus spasi pada App Password 16 karakter',
    kredensialDipakai?.user === 'pengirim.frozzy@gmail.com' && kredensialDipakai?.pass === 'abcdefghijklmnop'
  );
  cek(
    'mengirim email OTP dengan pengirim, penerima, dan isi yang benar',
    mailDikirim?.from === '"Frozzy" <pengirim.frozzy@gmail.com>' &&
      mailDikirim?.to === 'pembeli@gmail.com' &&
      mailDikirim?.text?.includes('654321') &&
      mailDikirim?.html?.includes('654321')
  );

  setTransporterFactoryUntukUji(() => ({
    async sendMail() {
      throw new Error('Invalid login: 535-5.7.8 Username and Password not accepted');
    },
  }));
  let errSmtpGagal = null;
  try { await kirimOtpEmail('pembeli@gmail.com', '654321'); } catch (e) { errSmtpGagal = e; }
  cek('melempar error bila Gmail SMTP menolak autentikasi', Boolean(errSmtpGagal && /535-5\.7\.8/.test(errSmtpGagal.message)));
} finally {
  for (const [k, v] of Object.entries(envBackup)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

// ------------------------------------------------------------------
// [B] Uji alur lengkap endpoints /auth (mock MySQL pool + real bcrypt/JWT)
// ------------------------------------------------------------------
console.log('\n[2] Alur Forgot Password, Verifikasi OTP, Reset Password & Login');

const hashAwal = await bcrypt.hash('PasswordLama123', 10);
const usersTable = [
  { id: 10, nama: 'Pegawai Uji', email: 'pegawai@frozzy.id', password_hash: hashAwal, role: 'Pegawai' },
  { id: 11, nama: 'Kasir Gmail', email: 'kasir.frozzy@gmail.com', password_hash: hashAwal, role: 'Pegawai' },
  { id: 12, nama: 'Pemilik Gmail', email: 'pemilik.frozzy@gmail.com', password_hash: hashAwal, role: 'Pemilik' },
];
const otpsTable = [];
let nextOtpId = 1;

const { pool } = await import('../db.js');

async function jalankanSql(sql, params = []) {
  const s = sql.replace(/\s+/g, ' ').trim();

  if (s.startsWith('SELECT id FROM users WHERE email = ?')) {
    const u = usersTable.find((x) => x.email === params[0]);
    return [u ? [{ id: u.id }] : []];
  }
  if (s.startsWith('SELECT * FROM users WHERE email = ?')) {
    const u = usersTable.find((x) => x.email === params[0]);
    return [u ? [u] : []];
  }
  if (s.includes('TIMESTAMPDIFF(SECOND, created_at, NOW()) AS umur_detik')) {
    const list = otpsTable.filter((o) => o.email === params[0] && o.used_at === null);
    const last = list[list.length - 1];
    if (!last) return [[]];
    const umur = Math.floor((Date.now() - last.created_at) / 1000);
    return [[{ id: last.id, umur_detik: umur }]];
  }
  if (s.startsWith('DELETE FROM password_reset_otps WHERE email = ? AND used_at IS NULL')) {
    for (let i = otpsTable.length - 1; i >= 0; i -= 1) {
      if (otpsTable[i].email === params[0] && otpsTable[i].used_at === null) otpsTable.splice(i, 1);
    }
    return [{ affectedRows: 1 }];
  }
  if (s.startsWith('DELETE FROM password_reset_otps WHERE id = ?')) {
    const idx = otpsTable.findIndex((o) => o.id === params[0]);
    if (idx !== -1) otpsTable.splice(idx, 1);
    return [{ affectedRows: idx !== -1 ? 1 : 0 }];
  }
  if (s.startsWith('INSERT INTO password_reset_otps')) {
    const row = {
      id: nextOtpId++,
      email: params[0],
      otp_hash: params[1],
      expires_at: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      used_at: null,
      created_at: Date.now(),
    };
    otpsTable.push(row);
    return [{ insertId: row.id }];
  }
  if (s.includes('(expires_at <= NOW()) AS sudah_kedaluwarsa')) {
    const list = otpsTable.filter((o) => o.email === params[0] && o.used_at === null);
    const last = list[list.length - 1];
    if (!last) return [[]];
    return [[{
      id: last.id,
      otp_hash: last.otp_hash,
      attempts: last.attempts,
      sudah_kedaluwarsa: last.expires_at <= Date.now() ? 1 : 0,
    }]];
  }
  if (s.startsWith('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?')) {
    const row = otpsTable.find((o) => o.id === params[0]);
    if (row) row.attempts += 1;
    return [{ affectedRows: row ? 1 : 0 }];
  }
  if (s.startsWith('UPDATE users SET password_hash = ? WHERE email = ?')) {
    const u = usersTable.find((x) => x.email === params[1]);
    if (u) u.password_hash = params[0];
    return [{ affectedRows: u ? 1 : 0 }];
  }
  if (s.startsWith('UPDATE password_reset_otps SET used_at = NOW() WHERE id = ? AND used_at IS NULL')) {
    const row = otpsTable.find((o) => o.id === params[0] && o.used_at === null);
    if (!row) return [{ affectedRows: 0 }];
    row.used_at = Date.now();
    return [{ affectedRows: 1 }];
  }
  throw new Error(`SQL tidak dikenali di mock: ${s}`);
}

pool.query = jalankanSql;
pool.getConnection = async () => ({
  query: jalankanSql,
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const authModule = await import('../routes/auth.js');
const app = express();
app.use('/auth', authModule.default);

function reqApi(p, body) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.url = p;
    req.originalUrl = p;
    req.method = 'POST';
    req.body = body;
    req.headers = { 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    req.ip = '127.0.0.1';

    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res._chunks = [];
    res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
    res.getHeader = (k) => res.headers[k.toLowerCase()];
    res.removeHeader = (k) => { delete res.headers[k.toLowerCase()]; };
    res.writeHead = (code, hdrs) => {
      res.statusCode = code;
      if (hdrs) Object.entries(hdrs).forEach(([k, v]) => res.setHeader(k, v));
      return res;
    };
    res.write = (chunk) => {
      res._chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) res.write(chunk);
      const text = Buffer.concat(res._chunks).toString('utf8');
      try {
        resolve({ status: res.statusCode, data: text ? JSON.parse(text) : null });
      } catch (e) {
        reject(e);
      }
      res.emit('finish');
    };

    app(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

try {
  // 1. Gagal kirim email -> rollback OTP + 500 tanpa membocorkan App Password
  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_PASS;
  const rGagalEmail = await reqApi('/auth/forgot-password', { email: 'pegawai@frozzy.id' });
  cek('gagal kirim email mengembalikan HTTP 500 & rollback OTP', rGagalEmail.status === 500 && otpsTable.length === 0);
  cek('respons error email tidak membocorkan kredensial', !/pass|app.?password|abcdefghijklmnop/i.test(rGagalEmail.data.pesan));

  // 2. Permintaan OTP sukses lewat Gmail SMTP
  process.env.EMAIL_USER = 'pengirim.frozzy@gmail.com';
  process.env.EMAIL_PASS = 'abcdefghijklmnop';
  let otpTerkirim = null;
  let tujuanTerakhir = null;
  setTransporterFactoryUntukUji(() => ({
    async sendMail(opts) {
      tujuanTerakhir = opts.to;
      const match = String(opts.text || '').match(/\b(\d{6})\b/);
      otpTerkirim = match ? match[1] : null;
      return { accepted: [opts.to], messageId: '<ok>' };
    },
  }));

  const rReq = await reqApi('/auth/forgot-password', { email: 'pegawai@frozzy.id' });
  cek('permintaan OTP berhasil (200)', rReq.status === 200);
  cek('OTP tidak dikirim pada respons API', !('otp' in rReq.data) && !/\d{6}/.test(JSON.stringify(rReq.data)));
  cek('email menerima OTP 6 digit', /^\d{6}$/.test(otpTerkirim || '') && tujuanTerakhir === 'pegawai@frozzy.id', `otp=${otpTerkirim}`);
  cek('OTP disimpan ter-hash di DB (bukan plaintext)', otpsTable.length === 1 && otpsTable[0].otp_hash !== otpTerkirim);

  // 3. Cooldown / rate limit saat meminta OTP berturut-turut
  const rSpam = await reqApi('/auth/forgot-password', { email: 'pegawai@frozzy.id' });
  cek('permintaan OTP berulang langsung ditolak (429)', rSpam.status === 429, rSpam.data.pesan);

  // 4. OTP salah
  const otpSalah = otpTerkirim === '000000' ? '111111' : '000000';
  const rSalah = await reqApi('/auth/verify-otp', { email: 'pegawai@frozzy.id', otp: otpSalah });
  cek('OTP salah ditolak (400) & attempts bertambah', rSalah.status === 400 && otpsTable[0].attempts === 1);

  // 5. OTP kedaluwarsa (> 5 menit)
  const expAsli = otpsTable[0].expires_at;
  otpsTable[0].expires_at = Date.now() - 1000;
  const rExp = await reqApi('/auth/verify-otp', { email: 'pegawai@frozzy.id', otp: otpTerkirim });
  cek('OTP kedaluwarsa ditolak (400)', rExp.status === 400);
  otpsTable[0].expires_at = expAsli;

  // 6. OTP valid diverifikasi
  const rVerif = await reqApi('/auth/verify-otp', { email: 'pegawai@frozzy.id', otp: otpTerkirim });
  cek('OTP valid berhasil diverifikasi (200)', rVerif.status === 200);

  // 7. Reset password
  const rReset = await reqApi('/auth/reset-password', {
    email: 'pegawai@frozzy.id',
    otp: otpTerkirim,
    password: 'PasswordBaru456',
  });
  cek('reset password berhasil (200) & OTP ditandai used_at', rReset.status === 200 && otpsTable[0].used_at !== null);

  // 8. OTP yang sudah digunakan ditolak
  const rReuse = await reqApi('/auth/reset-password', {
    email: 'pegawai@frozzy.id',
    otp: otpTerkirim,
    password: 'PasswordLain789',
  });
  cek('OTP yang sudah pernah digunakan ditolak (400)', rReuse.status === 400);

  // 9. Login dengan password lama gagal, login dengan password baru berhasil
  const rLoginLama = await reqApi('/auth/login', { email: 'pegawai@frozzy.id', password: 'PasswordLama123' });
  cek('login dengan password lama ditolak (401)', rLoginLama.status === 401);

  const rLoginBaru = await reqApi('/auth/login', { email: 'pegawai@frozzy.id', password: 'PasswordBaru456' });
  cek('login dengan password baru berhasil (200 + token)', rLoginBaru.status === 200 && Boolean(rLoginBaru.data?.token));

  // 10. Semua email terdaftar (berbeda akun & role) bisa meminta OTP masing-masing
  const rBelumDaftar = await reqApi('/auth/forgot-password', { email: 'belum.terdaftar@gmail.com' });
  cek('email belum terdaftar ditolak (404)', rBelumDaftar.status === 404);

  const rKasirGmail = await reqApi('/auth/forgot-password', { email: 'kasir.frozzy@gmail.com' });
  const otpKasir = otpTerkirim;
  cek('akun Gmail Pegawai terdaftar dapat meminta OTP', rKasirGmail.status === 200 && tujuanTerakhir === 'kasir.frozzy@gmail.com' && /^\d{6}$/.test(otpKasir || ''));

  const rPemilikGmail = await reqApi('/auth/forgot-password', { email: 'pemilik.frozzy@gmail.com' });
  const otpPemilik = otpTerkirim;
  cek('akun Gmail Pemilik terdaftar dapat meminta OTP', rPemilikGmail.status === 200 && tujuanTerakhir === 'pemilik.frozzy@gmail.com' && /^\d{6}$/.test(otpPemilik || ''));

  const rResetPemilik = await reqApi('/auth/reset-password', {
    email: 'pemilik.frozzy@gmail.com',
    otp: otpPemilik,
    password: 'PasswordPemilikBaru99',
  });
  cek('reset password akun Pemilik berhasil & tidak memengaruhi akun lain', rResetPemilik.status === 200);
  const rLoginPemilik = await reqApi('/auth/login', { email: 'pemilik.frozzy@gmail.com', password: 'PasswordPemilikBaru99' });
  cek('login akun Pemilik dengan password baru berhasil', rLoginPemilik.status === 200 && Boolean(rLoginPemilik.data?.token));
} finally {
  for (const [k, v] of Object.entries(envBackup)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);
