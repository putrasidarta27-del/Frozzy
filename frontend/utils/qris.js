import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import * as Sharing from 'expo-sharing';
import {
  cacheDirectory,
  copyAsync,
  downloadAsync,
  readAsStringAsync,
  writeAsStringAsync,
  EncodingType,
  StorageAccessFramework,
} from 'expo-file-system/legacy';

export const QRIS_RESMI_ASSET = require('../assets/images/qris-frozzy.png');

/**
 * Mengunduh / menyimpan gambar QRIS asli (QRIS-Frozzy.png) dari aset lokal
 * tanpa mengubah kualitas maupun pola QR.
 */
export async function unduhQrisResmi() {
  const asset = Asset.fromModule(QRIS_RESMI_ASSET);
  await asset.downloadAsync();
  const sourceUri = asset.localUri || asset.uri;

  if (!sourceUri) {
    return { ok: false, pesan: 'Aset gambar QRIS tidak ditemukan.' };
  }

  if (Platform.OS === 'web') {
    const doc = globalThis?.document;
    if (doc) {
      const link = doc.createElement('a');
      link.href = sourceUri;
      link.download = 'QRIS-Frozzy.png';
      doc.body.appendChild(link);
      link.click();
      doc.body.removeChild(link);
      return { ok: true, pesan: 'QRIS-Frozzy.png berhasil diunduh.' };
    }
    return { ok: false, pesan: 'Browser tidak mendukung unduhan langsung.' };
  }

  if (!cacheDirectory) {
    return { ok: false, pesan: 'Direktori penyimpanan sementara tidak tersedia.' };
  }

  const destUri = `${cacheDirectory}QRIS-Frozzy.png`;
  if (sourceUri.startsWith('file://')) {
    await copyAsync({ from: sourceUri, to: destUri });
  } else {
    await downloadAsync(sourceUri, destUri);
  }

  if (Platform.OS === 'android' && StorageAccessFramework) {
    try {
      const perm = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!perm.granted) {
        return {
          ok: false,
          dibatalkan: true,
          pesan: 'Izin akses folder penyimpanan belum diberikan.',
        };
      }
      const base64 = await readAsStringAsync(destUri, { encoding: EncodingType.Base64 });
      const fileUri = await StorageAccessFramework.createFileAsync(
        perm.directoryUri,
        'QRIS-Frozzy',
        'image/png'
      );
      await writeAsStringAsync(fileUri, base64, { encoding: EncodingType.Base64 });
      return { ok: true, pesan: 'QRIS-Frozzy.png berhasil disimpan ke perangkat.' };
    } catch (err) {
      // Fallback ke share sheet Android jika SAF gagal pada perangkat tertentu
      const bisaShare = await Sharing.isAvailableAsync();
      if (!bisaShare) {
        return { ok: false, pesan: err?.message || 'Gagal menyimpan gambar QRIS.' };
      }
    }
  }

  const bisaShare = await Sharing.isAvailableAsync();
  if (!bisaShare) {
    return { ok: false, pesan: 'Perangkat ini tidak mendukung penyimpanan atau berbagi file.' };
  }

  await Sharing.shareAsync(destUri, {
    mimeType: 'image/png',
    UTI: 'public.png',
    dialogTitle: 'Simpan QRIS-Frozzy.png',
  });

  return {
    ok: true,
    pesan:
      Platform.OS === 'ios'
        ? 'QRIS-Frozzy.png siap disimpan. Pilih "Save Image" untuk menyimpan ke Galeri.'
        : 'QRIS-Frozzy.png siap disimpan ke perangkat.',
  };
}
