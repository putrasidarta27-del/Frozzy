/* global setTimeout, clearTimeout */
import { useEffect, useState } from 'react';
import { Stack, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ProductProvider } from '../context/ProductContext'; // 1. Import ProductProvider
import { TransaksiProvider } from '../context/TransaksiContext'; // [DITAMBAHKAN]
import SplashFrozzy from '../components/SplashFrozzy';

// Layar tujuan yang boleh dibuka dari notifikasi (daftar putih)
const LAYAR_BOLEH = ['/(app)/produk', '/(app)/beranda'];
const SPLASH_MIN_MS = 2500;

function Navigator() {
  const { token, loading, connectionError, retrySession } = useAuth();
  const [splashSelesai, setSplashSelesai] = useState(false);

  // Jeda minimum Splash Screen hanya saat aplikasi pertama kali dibuka.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSplashSelesai(true);
    }, SPLASH_MIN_MS);

    return () => clearTimeout(timer);
  }, []);

  // [DITAMBAHKAN] Ketuk notifikasi di HP -> pindah ke layar sesuai data.screen
  useEffect(() => {
    if (!splashSelesai || loading || !token || connectionError) return;

    function bukaLayar(response) {
      const screen = response?.notification?.request?.content?.data?.screen;
      if (typeof screen === 'string' && LAYAR_BOLEH.includes(screen)) {
        router.push(screen);
      }
    }

    // Aplikasi dibuka dari keadaan mati lewat ketukan notifikasi
    const terakhir = Notifications.getLastNotificationResponse();
    if (terakhir) bukaLayar(terakhir);

    // Aplikasi sedang jalan / di latar belakang
    const langganan = Notifications.addNotificationResponseReceivedListener(bukaLayar);
    return () => langganan.remove();
  }, [splashSelesai, loading, token, connectionError]);

  const tampilkanError = splashSelesai && !loading && Boolean(connectionError);

  if (!splashSelesai || loading || tampilkanError) {
    return (
      <SplashFrozzy
        loading={loading}
        error={tampilkanError ? connectionError : null}
        onRetry={retrySession}
      />
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // [DIUBAH] Nonaktifkan animasi transisi antarhalaman (instant navigation).
        // Hanya satu layar tampil pada satu waktu; tidak ada slide/tumpukan.
        animation: 'none',
      }}
    >
      {!token ? (
        <Stack.Screen name="sign-in" options={{ title: 'Login' }} />
      ) : (
        <Stack.Screen name="(app)" />
      )}
    </Stack>
  );
}

// 2. Aplikasi dibungkus AuthProvider > ProductProvider > TransaksiProvider
// [DITAMBAHKAN] TransaksiProvider harus di dalam ProductProvider (memakai data produk dan login)
export default function RootLayout() {
  return (
    <AuthProvider>
      <ProductProvider>
        <TransaksiProvider>
          <Navigator />
        </TransaksiProvider>
      </ProductProvider>
    </AuthProvider>
  );
}
