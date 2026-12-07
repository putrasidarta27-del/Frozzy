import { Stack } from 'expo-router';

export default function AppLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // [DIUBAH] Nonaktifkan animasi transisi antarhalaman (instant navigation).
        // Berlaku untuk seluruh halaman: Beranda, Produk, Transaksi, Riwayat
        // Transaksi, Barang Masuk, Laporan, dan lainnya. Hanya satu layar tampil
        // pada satu waktu, tanpa efek slide atau halaman bertumpuk.
        // Perilaku Back Android tetap normal (animation hanya mematikan animasi
        // visual, bukan logika stack/back).
        animation: 'none',
      }}
    >
      <Stack.Screen name="beranda" />
    </Stack>
  );
}
