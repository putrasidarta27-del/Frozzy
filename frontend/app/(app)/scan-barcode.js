import React, { useState, useRef, useCallback } from 'react';

import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  Alert,
  TextInput,
  ActivityIndicator,
  Linking,
} from 'react-native';
import {
  CameraView,
  useCameraPermissions,
} from 'expo-camera';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router'; // [DIUBAH] tambah useLocalSearchParams, useFocusEffect
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useProducts } from '../../context/ProductContext';
import { useAuth } from '../../context/AuthContext';
import { cariProdukDenganBarcode, BASE_URL } from '../../services/produkService';

const angka = (teks) => parseInt(String(teks).replace(/\D/g, ''), 10) || 0;
const rapikanBarcode = (kode) =>
  String(kode ?? '').trim().replace(/[\s-]/g, '').toUpperCase();
const variasiBarcode = (kode) => {
  const kandidat = [kode];
  if (/^\d{12}$/.test(kode)) kandidat.push(`0${kode}`);
  if (/^\d{13}$/.test(kode) && kode.startsWith('0')) kandidat.push(kode.slice(1));
  return kandidat;
};
const BARCODE_TYPES = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
];

export default function ScanBarcodeScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [isFocused, setIsFocused] = useState(true);
  const [hasilScan, setHasilScan] = useState(null);
  const [cameraSiap, setCameraSiap] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchAktif, setTorchAktif] = useState(false);
  const [memprosesScan, setMemprosesScan] = useState(false);
  const scanLockRef = useRef(false);
  const { produkList } = useProducts();
  const { token } = useAuth();
  const [qty, setQty] = useState(1);
  const [kodeManual, setKodeManual] = useState('');

  // [DITAMBAHKAN] Mode 'isi' = hanya mengambil kode barcode untuk form tambah/edit produk
  const params = useLocalSearchParams();
  const modeIsi = params.mode === 'isi';
  const kembaliKe = params.kembaliKe ? String(params.kembaliKe) : '/(app)/tambah-produk';
  const idProduk = params.idProduk ? String(params.idProduk) : '';

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      scanLockRef.current = false;
      return () => {
        setIsFocused(false);
        setTorchAktif(false);
      };
    }, [])
  );

  // [DITAMBAHKAN] Kirim kode ke form lalu kembali ke form
  const pakaiKode = (kode) => {
    router.navigate({
      pathname: kembaliKe,
      params: {
        kodeScan: String(kode).trim(),
        kodeScanId: String(Date.now()),
        ...(idProduk ? { id: idProduk } : {}),
      },
    });
  };

  const resetScan = () => {
    scanLockRef.current = false;
    setMemprosesScan(false);
    setCameraError('');
    setHasilScan(null);
  };

  const prosesKode = async (rawData, type = 'manual') => {
    const kode = rapikanBarcode(rawData);
    if (!kode) return;
    setQty(1);

    if (modeIsi) {
      setHasilScan({ data: kode, type, produk: null });
      setMemprosesScan(false);
      pakaiKode(kode);
      return;
    }

    try {
      let ditemukan = null;
      for (const kandidat of variasiBarcode(kode)) {
        ditemukan = produkList.find(
          (p) => rapikanBarcode(p.sku) === kandidat
        );
        if (ditemukan) break;
      }

      if (!ditemukan && token) {
        try {
          const row = await cariProdukDenganBarcode(token, kode);
          ditemukan = produkList.find((p) => String(p.id) === String(row.id_produk));
          if (!ditemukan) {
            ditemukan = {
              id: String(row.id_produk),
              nama: row.nama_produk,
              kategori: row.kategori,
              sku: row.barcode,
              harga: `Rp${Number(row.harga_jual).toLocaleString('id-ID')}`,
              stok: `${row.stok_terakhir} pcs`,
              temp: '-18°C',
              image: row.image_url ? { uri: `${BASE_URL}${row.image_url}` } : null,
            };
          }
        } catch (e) {
          if (!/tidak ditemukan/i.test(e?.message || '')) {
            setCameraError(e?.message || 'Gagal mencari produk berdasarkan barcode.');
          }
        }
      }

      setHasilScan({ data: kode, type, produk: ditemukan || null });
    } finally {
      setMemprosesScan(false);
    }
  };

  const handleBarCodeScanned = (result) => {
    if (scanLockRef.current) return;
    const rawData = rapikanBarcode(result?.data);
    if (!rawData) return;

    scanLockRef.current = true;
    setMemprosesScan(true);
    setTorchAktif(false);

    if (modeIsi) {
      prosesKode(rawData, result?.type || 'barcode');
      return;
    }
    prosesKode(rawData, result?.type || 'barcode');
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <Text style={styles.textNormal}>Memeriksa izin kamera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    const bisaTanyaLagi = permission.canAskAgain !== false;
    return (
      <View style={styles.center}>
        <MaterialCommunityIcons name="camera-off" size={48} color="#0052CC" style={{ marginBottom: 16 }} />
        <Text style={styles.title}>Izin Kamera Dibutuhkan</Text>
        <Text style={styles.description}>
          {bisaTanyaLagi
            ? 'Frozzy membutuhkan akses kamera untuk memindai barcode produk di gudang.'
            : 'Izin kamera ditolak. Aktifkan izin Kamera melalui Pengaturan perangkat (Aplikasi > Izin > Kamera), lalu kembali ke halaman ini.'}
        </Text>
        {bisaTanyaLagi ? (
          <TouchableOpacity style={styles.primaryButton} onPress={requestPermission} activeOpacity={0.8}>
            <MaterialCommunityIcons name="camera-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Izinkan Kamera</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.primaryButton} onPress={() => Linking.openSettings()} activeOpacity={0.8}>
            <MaterialCommunityIcons name="cog-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Buka Pengaturan</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.secondaryButton} onPress={() => router.back()} activeOpacity={0.7}>
          <Text style={styles.secondaryButtonText}>Kembali</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Cari produk berdasarkan barcode/SKU hasil scan
  const produkCocok = hasilScan?.produk || null;

  const stokProduk = produkCocok ? angka(produkCocok.stok) : 0;
  const habis = produkCocok ? stokProduk <= 0 : false;

  const cariManual = () => {
    const kode = rapikanBarcode(kodeManual);
    if (!kode) {
      Alert.alert('Perhatian', 'Ketik kode barcode terlebih dahulu.');
      return;
    }
    scanLockRef.current = true;
    setMemprosesScan(true);
    prosesKode(kode, 'manual');
    setKodeManual('');
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
          <MaterialCommunityIcons name="arrow-left" size={20} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Pemindai Barcode Gudang</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!hasilScan ? (
          <>
            <Text style={styles.instructionText}>
              {modeIsi
                ? 'Arahkan kamera ke barcode pada kemasan. Kodenya akan diisikan ke form produk.'
                : 'Arahkan kamera ke barcode produk (Code 128 / EAN) pada kemasan frozen food.'}
            </Text>

            <View style={styles.cameraContainer}>
              {isFocused && !cameraError ? (
                <CameraView
                  style={styles.camera}
                  facing="back"
                  enableTorch={torchAktif}
                  autofocus="on"
                  zoom={0}
                  barcodeScannerSettings={{
                    barcodeTypes: BARCODE_TYPES,
                  }}
                  onCameraReady={() => setCameraSiap(true)}
                  onMountError={(e) => {
                    setCameraError(e?.message || 'Kamera gagal diaktifkan pada perangkat ini.');
                  }}
                  onBarcodeScanned={handleBarCodeScanned}
                />
              ) : cameraError ? (
                <View style={styles.cameraErrorBox}>
                  <MaterialCommunityIcons name="camera-off-outline" size={36} color="#FCA5A5" />
                  <Text style={styles.cameraErrorText}>{cameraError}</Text>
                  <TouchableOpacity
                    style={styles.retryCamBtn}
                    onPress={() => {
                      setCameraError('');
                      setCameraSiap(false);
                    }}
                  >
                    <Text style={styles.retryCamText}>Coba Aktifkan Lagi</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.scanOverlayBox} pointerEvents="none">
                <View style={styles.scanLaser} />
              </View>

              {/* Status kamera & tombol senter */}
              <View style={styles.cameraTopBar}>
                <View style={styles.scanStatusPill}>
                  {memprosesScan || !cameraSiap ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <MaterialCommunityIcons name="barcode-scan" size={14} color="#FFFFFF" />
                  )}
                  <Text style={styles.scanStatusText}>
                    {memprosesScan
                      ? 'Memproses barcode...'
                      : cameraSiap
                        ? 'Arahkan ke barcode'
                        : 'Menyiapkan kamera...'}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.torchButton, torchAktif && styles.torchButtonActive]}
                  onPress={() => setTorchAktif((v) => !v)}
                  activeOpacity={0.8}
                  accessibilityLabel="Nyalakan atau matikan senter"
                >
                  <MaterialCommunityIcons
                    name={torchAktif ? 'flashlight' : 'flashlight-off'}
                    size={20}
                    color="#FFFFFF"
                  />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.tipsCard}>
              <MaterialCommunityIcons name="information-outline" size={18} color="#0052CC" />
              <Text style={styles.tipsText}>
                Pastikan pencahayaan cukup agar pemindai dapat membaca garis barcode dengan cepat.
              </Text>
            </View>

            {/* Input manual bila barcode rusak atau tidak terbaca */}
            <View style={styles.manualCard}>
              <Text style={styles.manualTitle}>Barcode rusak atau tidak terbaca?</Text>
              <Text style={styles.manualDesc}>Ketik kode barcode secara manual.</Text>
              <View style={styles.manualRow}>
                <TextInput
                  style={styles.manualInput}
                  value={kodeManual}
                  onChangeText={setKodeManual}
                  placeholder="Contoh: SKU-CKN01"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="characters"
                  returnKeyType="search"
                  onSubmitEditing={cariManual}
                />
                <TouchableOpacity style={styles.manualBtn} onPress={cariManual} activeOpacity={0.8}>
                  <MaterialCommunityIcons name={modeIsi ? 'check' : 'magnify'} size={20} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          </>
        ) : produkCocok ? (
          /* HALAMAN 14 FIGMA: PRODUK KETEMU & COCOK */
          <View style={styles.resultCard}>
            <View style={styles.badgeSuccess}>
              <MaterialCommunityIcons name="check-circle" size={14} color="#16A34A" />
              <Text style={styles.badgeSuccessText}>
                Barcode Terbaca ({hasilScan.data})
              </Text>
            </View>

            <View style={styles.productRow}>
              {produkCocok.image ? (
                <Image source={produkCocok.image} style={styles.productImage} resizeMode="cover" />
              ) : (
                <View style={[styles.productImage, { justifyContent: 'center', alignItems: 'center', backgroundColor: '#F1F5F9' }]}>
                  <MaterialCommunityIcons name="cube-outline" size={28} color="#64748B" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.productCategory}>{produkCocok.kategori}</Text>
                <Text style={styles.productName}>{produkCocok.nama}</Text>
                <Text style={styles.productSku}>SKU: {produkCocok.sku}</Text>
                <Text style={styles.productPrice}>{produkCocok.harga}</Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <View style={styles.infoBoxItem}>
                <Text style={styles.infoBoxLabel}>Stok Tersedia</Text>
                <Text style={[styles.infoBoxValue, habis && { color: '#B91C1C' }]}>
                  {habis ? 'Habis' : produkCocok.stok}
                </Text>
              </View>
              <View style={styles.infoBoxItem}>
                <Text style={styles.infoBoxLabel}>Suhu Ruang</Text>
                <Text style={[styles.infoBoxValue, { color: '#0052CC' }]}>{produkCocok.temp || '-18°C'}</Text>
              </View>
            </View>

            {/* Stepper Jumlah */}
            <View style={styles.stepperSection}>
              <Text style={styles.inputLabel}>Jumlah Ambil</Text>
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() => setQty(Math.max(1, qty - 1))}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="minus" size={18} color="#0F172A" />
                </TouchableOpacity>
                <Text style={styles.stepperValue}>{qty}</Text>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() => {
                    if (qty + 1 > stokProduk) {
                      Alert.alert('Stok tidak cukup', `Stok "${produkCocok.nama}" hanya ${stokProduk} pcs.`);
                      return;
                    }
                    setQty(qty + 1);
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="plus" size={18} color="#0F172A" />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, habis && { opacity: 0.5 }]}
              disabled={habis}
              onPress={() => {
                router.navigate({
                  pathname: '/(app)/penjualan',
                  params: {
                    scanBarcode: produkCocok.sku,
                    scanQty: String(qty),
                    scanId: String(Date.now()),
                  },
                });
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="cart-plus" size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>{habis ? 'Stok Habis' : 'Masukkan ke Penjualan'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={resetScan}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="scan-helper" size={18} color="#0F172A" />
              <Text style={styles.secondaryButtonText}>Scan Ulang Barcode Lain</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* HALAMAN 15 FIGMA: PRODUK TIDAK DITEMUKAN */
          <View style={styles.resultCard}>
            <View style={styles.badgeDanger}>
              <MaterialCommunityIcons name="alert-circle" size={14} color="#DC2626" />
              <Text style={styles.badgeDangerText}>Tidak Terdaftar di Database</Text>
            </View>

            <View style={styles.notFoundBox}>
              <MaterialCommunityIcons name="barcode-off" size={48} color="#94A3B8" style={{ marginBottom: 10 }} />
              <Text style={styles.notFoundTitle}>Produk Tidak Ditemukan</Text>
              <Text style={styles.notFoundCode}>Nomor Barcode: {hasilScan.data}</Text>
              <Text style={styles.notFoundDesc}>
                Barcode ini belum terdaftar pada sistem inventaris Frozzy. Anda dapat mendaftarkannya melalui menu Tambah Produk.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => {
                router.push({
                  pathname: '/(app)/tambah-produk',
                  params: { barcode: String(hasilScan.data) },
                });
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="plus-box" size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Daftarkan Produk Baru</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={resetScan}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="refresh" size={18} color="#0F172A" />
              <Text style={styles.secondaryButtonText}>Scan Ulang</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  scrollContent: { padding: 16, paddingBottom: 40 },
  instructionText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 16, lineHeight: 18 },
  cameraContainer: {
    width: '100%',
    height: 380,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#000000',
    position: 'relative',
    marginBottom: 16,
  },
  camera: { flex: 1 },
  scanOverlayBox: {
    position: 'absolute',
    top: '25%',
    left: '10%',
    right: '10%',
    height: 180,
    borderWidth: 2,
    borderColor: 'rgba(0, 82, 204, 0.8)',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanLaser: { width: '90%', height: 2, backgroundColor: '#EF4444', shadowColor: '#EF4444', shadowRadius: 6, shadowOpacity: 0.8 },
  cameraTopBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  scanStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  scanStatusText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  torchButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  torchButtonActive: {
    backgroundColor: '#0052CC',
    borderColor: '#FFFFFF',
  },
  cameraErrorBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 10,
  },
  cameraErrorText: { color: '#F8FAFC', fontSize: 12, textAlign: 'center', lineHeight: 17 },
  retryCamBtn: {
    backgroundColor: '#0052CC',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryCamText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tipsCard: {
    flexDirection: 'row',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  tipsText: { flex: 1, fontSize: 12, color: '#1E40AF', lineHeight: 16 },

  manualCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  manualTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  manualDesc: { fontSize: 12, color: '#64748B', marginTop: 2, marginBottom: 10 },
  manualRow: { flexDirection: 'row', gap: 10 },
  manualInput: {
    flex: 1,
    height: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    fontSize: 13,
    color: '#0F172A',
  },
  manualBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0052CC',
    justifyContent: 'center',
    alignItems: 'center',
  },

  resultCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 6,
    elevation: 2,
  },
  badgeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 6,
    marginBottom: 14,
  },
  badgeSuccessText: { fontSize: 11, fontWeight: '700', color: '#16A34A' },
  badgeDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 6,
    marginBottom: 14,
  },
  badgeDangerText: { fontSize: 11, fontWeight: '700', color: '#DC2626' },
  productRow: { flexDirection: 'row', gap: 14, marginBottom: 16, alignItems: 'center' },
  productImage: { width: 70, height: 70, borderRadius: 12, backgroundColor: '#F1F5F9' },
  productCategory: { fontSize: 11, color: '#64748B', fontWeight: '600', marginBottom: 2 },
  productName: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 4 },
  productSku: { fontSize: 11, color: '#64748B', marginBottom: 4 },
  productPrice: { fontSize: 14, fontWeight: '700', color: '#0052CC' },
  infoGrid: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  infoBoxItem: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  infoBoxLabel: { fontSize: 11, color: '#64748B', marginBottom: 4 },
  infoBoxValue: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  stepperSection: { marginBottom: 20 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, height: 46, gap: 20 },
  stepperBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#CBD5E1' },
  stepperValue: { fontSize: 15, fontWeight: '700', color: '#0F172A', minWidth: 30, textAlign: 'center' },
  notFoundBox: { alignItems: 'center', paddingVertical: 20, paddingHorizontal: 10 },
  notFoundTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 6 },
  notFoundCode: { fontSize: 13, fontWeight: '600', color: '#0052CC', marginBottom: 10, backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  notFoundDesc: { fontSize: 12, color: '#64748B', textAlign: 'center', lineHeight: 18 },
  primaryButton: {
    flexDirection: 'row',
    backgroundColor: '#0052CC',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
    shadowColor: '#0052CC',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryButton: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  secondaryButtonText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginBottom: 8, textAlign: 'center' },
  description: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 20, lineHeight: 18 },
  textNormal: { fontSize: 14, color: '#0F172A' },
});