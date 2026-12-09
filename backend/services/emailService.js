import nodemailer from 'nodemailer';

const EMAIL_TIMEOUT_MS = 15000;

function buatKontenOtp(otp) {
  const otpAman = String(otp ?? '').replace(/[^0-9]/g, '');
  return {
    subject: 'Kode OTP Reset Password Frozzy',
    text: `Kode OTP kamu adalah ${otpAman}. Kode berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.`,
    html: `
      <div style="font-family:Arial,sans-serif;padding:20px">
        <h2>Reset Password Frozzy</h2>
        <p>Gunakan kode OTP berikut untuk mengatur ulang password:</p>
        <h1 style="letter-spacing:8px;color:#0052CC">${otpAman}</h1>
        <p>Kode berlaku selama 5 menit.</p>
        <p>Jangan bagikan kode ini kepada siapa pun.</p>
      </div>
    `,
  };
}

// Memudahkan pengujian unit mengganti factory transporter tanpa menyentuh logika produksi.
let buatTransporterFn = (user, pass) =>
  nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    connectionTimeout: EMAIL_TIMEOUT_MS,
    greetingTimeout: EMAIL_TIMEOUT_MS,
    socketTimeout: EMAIL_TIMEOUT_MS,
  });

export function setTransporterFactoryUntukUji(fn) {
  buatTransporterFn = fn;
}

export async function kirimOtpEmail(email, otp) {
  const emailTujuan = String(email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(emailTujuan)) {
    throw new Error('Alamat email penerima tidak valid.');
  }

  const emailUser = String(process.env.EMAIL_USER || '').trim();
  // Google menampilkan App Password 16 karakter dengan spasi per 4 huruf; hapus spasi jika ada.
  const emailPass = String(process.env.EMAIL_PASS || '').replace(/\s+/g, '');

  if (!emailUser || !emailPass) {
    throw new Error('Konfigurasi Gmail SMTP (EMAIL_USER / EMAIL_PASS) belum diisi di backend/.env.');
  }

  if (!/^\S+@\S+\.\S+$/.test(emailUser)) {
    throw new Error('Format EMAIL_USER di backend/.env tidak valid.');
  }

  const transporter = buatTransporterFn(emailUser, emailPass);
  const konten = buatKontenOtp(otp);

  return transporter.sendMail({
    from: `"Frozzy" <${emailUser}>`,
    to: emailTujuan,
    ...konten,
  });
}
