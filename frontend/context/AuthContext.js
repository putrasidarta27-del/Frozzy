/* global setTimeout, clearTimeout, AbortController */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import { apiFetch } from '../services/api';
import { router } from 'expo-router';
import { ambilExpoPushToken } from '../utils/notifications';
import { daftarkanTokenPush } from '../services/notificationService';

const AuthContext = createContext(null);
const TOKEN_KEY = 'access_token';
const SESSION_TIMEOUT_MS = 10000;

// Minta izin, ambil token push HP ini, lalu kirim ke backend.
// Tidak pernah melempar error supaya login tidak ikut gagal.
async function daftarkanPush(jwt) {
  try {
    const expoPushToken = await ambilExpoPushToken();
    if (!expoPushToken) return;
    await daftarkanTokenPush(jwt, expoPushToken);
  } catch (e) {
    console.log('Gagal mendaftarkan token push:', e?.message);
  }
}

// Periksa token di SecureStore ke /auth/me.
// Token hanya dihapus jika server menolak token (401/403/404), bukan saat koneksi gagal.
async function cekSesiTersimpan(signal) {
  const saved = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!saved) return { status: 'no-token' };

  try {
    const me = await apiFetch('/auth/me', {
      headers: { Authorization: `Bearer ${saved}` },
      signal,
    });
    return { status: 'ok', token: saved, user: me };
  } catch (e) {
    const tokenTidakValid = e?.status === 401 || e?.status === 403 || e?.status === 404;
    if (tokenTidakValid) {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      return { status: 'invalid' };
    }
    return {
      status: 'error',
      pesan:
        e?.name === 'AbortError'
          ? 'Koneksi ke server habis waktu. Periksa jaringan Anda lalu coba lagi.'
          : 'Tidak dapat terhubung ke server. Periksa koneksi internet atau server backend Anda.',
    };
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(null);

  const aktifRef = useRef(true);
  const controllerRef = useRef(null);

  const terapkanHasilSesi = useCallback((hasil) => {
    if (!aktifRef.current) return;
    if (hasil.status === 'ok') {
      setToken(hasil.token);
      setUser(hasil.user);
      setConnectionError(null);
      daftarkanPush(hasil.token);
    } else if (hasil.status === 'error') {
      setToken(null);
      setUser(null);
      setConnectionError(hasil.pesan);
    } else {
      setToken(null);
      setUser(null);
      setConnectionError(null);
    }
    setLoading(false);
  }, []);

  const jalankanPengecekan = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.abort();
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), SESSION_TIMEOUT_MS);

    return cekSesiTersimpan(controller.signal)
      .then((hasil) => {
        terapkanHasilSesi(hasil);
      })
      .catch(() => {
        terapkanHasilSesi({
          status: 'error',
          pesan: 'Tidak dapat terhubung ke server. Periksa koneksi internet atau server backend Anda.',
        });
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      });
  }, [terapkanHasilSesi]);

  useEffect(() => {
    aktifRef.current = true;
    jalankanPengecekan();

    return () => {
      aktifRef.current = false;
      if (controllerRef.current) {
        controllerRef.current.abort();
        controllerRef.current = null;
      }
    };
  }, [jalankanPengecekan]);

  const retrySession = useCallback(() => {
    setLoading(true);
    setConnectionError(null);
    return jalankanPengecekan();
  }, [jalankanPengecekan]);

  async function signIn(email, password, rememberMe = true) {
    // [DIUBAH] Kalau gagal, error dilempar ke layar login
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (rememberMe) {
      await SecureStore.setItemAsync(TOKEN_KEY, data.token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
    setToken(data.token);
    setUser(data.user);
    setConnectionError(null);

    // [DITAMBAHKAN] Daftarkan token push milik akun yang baru login
    daftarkanPush(data.token);

    // Pindah otomatis ke beranda setelah berhasil login
    router.replace('/(app)/beranda');
  }

  async function signOut() {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setConnectionError(null);
    router.replace('/sign-in');
  }

  // [DITAMBAHKAN] Ubah nama / email lewat PUT /auth/profil
  async function updateProfile(nama, email) {
    const data = await apiFetch('/auth/profil', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ nama, email }),
    });
    setUser(data.user); // profil di layar ikut berubah
    return data;
  }

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        connectionError,
        retrySession,
        signIn,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
