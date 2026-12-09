/* global setInterval, clearInterval */
import { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Image, Alert, BackHandler, Modal } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProducts } from '../../context/ProductContext';
import { useTransaksi, METODE_PEMBAYARAN } from '../../context/TransaksiContext';
import { QRIS_RESMI_ASSET, unduhQrisResmi } from '../../utils/qris';

const rupiah = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
const angka = (teks) => parseInt(String(teks).replace(/\D/g, ''), 10) || 0;
const QRIS_RESMI = QRIS_RESMI_ASSET;

function formatWaktuMidtrans(nilai) {
  if (!nilai) return '-';
  const s = String(nilai).trim();
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(' ', 'T')}+07:00` : s;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('id-ID');
}

export default function PembayaranScreen() {
  const params = useLocalSearchParams();
  const { produkList, refresh: refreshProduk } = useProducts(); // [DIUBAH] tambah refresh
  const { buatTransaksi, mulaiPembayaranDigital, cekStatusPembayaran, ambilDetail, refresh: refreshTransaksi } = useTransaksi();
  const insets = useSafeAreaInsets();

  const [metode, setMetode] = useState(METODE_PEMBAYARAN[0].key);
  const [memproses, setMemproses] = useState(false);
  const [bank, setBank] = useState('bca');
  const [payment, setPayment] = useState(null);
  // [DITAMBAHKAN - FND-002] kanal penjualan: toko/offline atau online (manual)
  const [kanal, setKanal] = useState(params.kanal === 'Online' ? 'Online' : 'Toko');
  const [namaPembeli, setNamaPembeli] = useState('');
  const [zoomQris, setZoomQris] = useState(false);
  const [mengunduhQris, setMengunduhQris] = useState(false);

  // Keranjang dikirim dari layar sebelumnya: [{ id_produk, jumlah }]
  let keranjang = [];
  try {
    keranjang = JSON.parse(params.keranjang || '[]');
  } catch {
    keranjang = [];
  }

  // Gabungkan dengan data produk di katalog untuk ditampilkan
  const baris = keranjang
    .map((k) => {
      const p = produkList.find((x) => x.id === String(k.id_produk));
      // [DIUBAH] tambah stokSaatIni untuk pemeriksaan stok
      return p ? { ...p, jumlah: k.jumlah, subtotal: angka(p.harga) * k.jumlah, stokSaatIni: angka(p.stok) } : null;
    })
    .filter(Boolean);

  const totalItem = baris.reduce((s, b) => s + b.jumlah, 0);
  const totalHarga = baris.reduce((s, b) => s + b.subtotal, 0);

  // [DITAMBAHKAN] Produk yang jumlahnya melebihi stok saat ini (Figma hal. 27)
  const kurang = baris.filter((b) => b.jumlah > b.stokSaatIni);
  const adaKurang = !memproses && kurang.length > 0;

  const [statusAkhir, setStatusAkhir] = useState(null);
  const [stokBerubah, setStokBerubah] = useState(null);
  const sedangPollingRef = useRef(false);
  const sudahRedirectRef = useRef(false);
  const mountedRef = useRef(true);
  const stokBerubahRef = useRef(null);

  useEffect(() => {
    stokBerubahRef.current = stokBerubah;
  }, [stokBerubah]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleBack = useCallback(() => {
    if (memproses || statusAkhir === 'Lunas') return true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(payment ? '/(app)/transaksi' : '/(app)/penjualan');
    }
    return true;
  }, [memproses, statusAkhir, payment]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  // Polling otomatis setiap 3 detik selama pembayaran digital masih Pending.
  // Saat backend mengonfirmasi status Lunas, langsung ambil detail transaksi dan pindah ke layar sukses.
  // Catatan: statusAkhir sengaja TIDAK dimasukkan ke dependency array agar setStatusAkhir('Lunas')
  // tidak memicu cleanup yang membatalkan proses redirect async.
  useEffect(() => {
    const orderId = payment?.order_id;
    const idTransaksi = payment?.id_transaksi;
    if (!orderId || !idTransaksi || sudahRedirectRef.current) return undefined;

    let aktif = true;
    const intervalId = setInterval(async () => {
      if (!aktif || sedangPollingRef.current || sudahRedirectRef.current) return;
      sedangPollingRef.current = true;
      try {
        const s = await cekStatusPembayaran(orderId);
        if (!mountedRef.current) return;
        const hasil = s?.status_pembayaran || 'Pending';

        if (hasil === 'Lunas' && !sudahRedirectRef.current) {
          sudahRedirectRef.current = true;
          clearInterval(intervalId);
          setStatusAkhir('Lunas');
          const stokFinal = s?.stokBerubah || stokBerubahRef.current || [];
          if (s?.stokBerubah) setStokBerubah(s.stokBerubah);

          const [detail] = await Promise.all([
            ambilDetail(idTransaksi),
            refreshProduk(),
            refreshTransaksi(),
          ]);
          if (!mountedRef.current) return;
          if (router.canDismiss()) router.dismissAll();
          router.replace({
            pathname: '/(app)/penjualan-sukses',
            params: {
              id: detail.id,
              stok: JSON.stringify(stokFinal),
            },
          });
          return;
        }

        if (aktif) {
          setStatusAkhir(hasil);
          if (hasil === 'Expired' || hasil === 'Batal' || hasil === 'Gagal') {
            clearInterval(intervalId);
          }
        }
      } catch {
        // Polling latar belakang: abaikan gangguan jaringan sementara agar UI tetap stabil
      } finally {
        sedangPollingRef.current = false;
      }
    }, 3000);

    return () => {
      aktif = false;
      clearInterval(intervalId);
    };
  }, [payment?.order_id, payment?.id_transaksi, cekStatusPembayaran, ambilDetail, refreshProduk, refreshTransaksi]);

  const handleUnduhQris = async () => {
    if (mengunduhQris) return;
    setMengunduhQris(true);
    try {
      const hasil = await unduhQrisResmi();
      if (hasil.ok) {
        Alert.alert('QRIS Diunduh', hasil.pesan || 'QRIS-Frozzy.png berhasil disimpan.');
      } else if (!hasil.dibatalkan) {
        Alert.alert('Gagal Mengunduh QRIS', hasil.pesan || 'Terjadi kesalahan saat menyimpan gambar QRIS.');
      }
    } catch (e) {
      Alert.alert('Gagal Mengunduh QRIS', e?.message || 'Tidak dapat mengunduh gambar QRIS.');
    } finally {
      setMengunduhQris(false);
    }
  };

  const handleBayar = async () => {
    if (baris.length === 0 || memproses || adaKurang || payment) return;

    // [DITAMBAHKAN] Catat stok sebelum dan sesudah untuk layar sukses (Figma hal. 20)
    const stokBerubah = baris.map((b) => ({
      nama: b.nama,
      jumlah: b.jumlah,
      sebelum: b.stokSaatIni,
      sesudah: b.stokSaatIni - b.jumlah,
    }));

    setMemproses(true);
    try {
      const items = keranjang.map((k) => ({ id_produk: k.id_produk, jumlah: k.jumlah }));
      if (metode === 'Transfer') {
        const result = await mulaiPembayaranDigital(metode, items, bank, namaPembeli, kanal);
        setPayment(result);
        setStatusAkhir(result?.status_pembayaran || 'Pending');
        // [DITAMBAHKAN] Simpan stokBerubah dari response
        if (result.stokBerubah) {
          setStokBerubah(result.stokBerubah);
        } else {
          // Fallback: hitung stokBerubah dari data produk lokal
          const stokFallback = baris.map((b) => ({
            nama: b.nama,
            jumlah: b.jumlah,
            sebelum: b.stokSaatIni,
            sesudah: b.stokSaatIni - b.jumlah,
          }));
          setStokBerubah(stokFallback);
        }
        refreshProduk();
        setMemproses(false);
        return;
      }
      const trx = await buatTransaksi(metode, items, kanal, namaPembeli);
      // Tutup layar penjualan dan pembayaran, supaya keranjang lama tidak tersisa
      if (router.canDismiss()) router.dismissAll();
      router.replace({
        pathname: '/(app)/penjualan-sukses',
        params: { id: trx.id, stok: JSON.stringify(stokBerubah) }, // [DIUBAH] kirim data stok
      });
    } catch (e) {
      Alert.alert(metode === 'Tunai' ? 'Transaksi Gagal' : 'Pembayaran Gagal', e.message);
      refreshProduk(); // [DITAMBAHKAN] muat ulang stok terbaru supaya kartu defisit akurat
      setMemproses(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.iconBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          disabled={memproses || statusAkhir === 'Lunas'}
        >
          <MaterialCommunityIcons name="arrow-left" size={22} color="#0052CC" />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Pembayaran</Text>
          <Text style={styles.headerSub}>Periksa pesanan lalu pilih metode</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* [DITAMBAHKAN] Kartu stok tidak mencukupi (Figma hal. 27) */}
        {adaKurang && (
          <View style={styles.kurangCard}>
            <View style={styles.kurangHeader}>
              <MaterialCommunityIcons name="alert-circle" size={20} color="#B91C1C" />
              <Text style={styles.kurangTitle}>Stok Tidak Mencukupi</Text>
              <View style={styles.defisitBadge}>
                <Text style={styles.defisitText}>DEFISIT</Text>
              </View>
            </View>
            <Text style={styles.kurangDesc}>
              Jumlah produk yang dipilih melebihi stok tersedia di inventaris. Sesuaikan jumlah sebelum menyimpan transaksi.
            </Text>

            {kurang.map((b) => (
              <View key={b.id} style={styles.kurangItem}>
                <Text style={styles.kurangNama}>{b.nama}</Text>
                <View style={styles.kurangRow}>
                  <Text style={styles.kurangLabel}>Stok tersedia</Text>
                  <Text style={styles.kurangValue}>{b.stokSaatIni} pcs</Text>
                </View>
                <View style={styles.kurangRow}>
                  <Text style={styles.kurangLabel}>Jumlah diminta</Text>
                  <Text style={[styles.kurangValue, { color: '#B91C1C' }]}>{b.jumlah} pcs</Text>
                </View>
                <View style={styles.kurangRow}>
                  <Text style={styles.kurangLabel}>Selisih kekurangan</Text>
                  <Text style={[styles.kurangValue, { color: '#B91C1C' }]}>-{b.jumlah - b.stokSaatIni} pcs</Text>
                </View>
              </View>
            ))}

            <TouchableOpacity style={styles.sesuaikanBtn} onPress={() => router.back()} activeOpacity={0.85}>
              <MaterialCommunityIcons name="tune-variant" size={18} color="#FFFFFF" />
              <Text style={styles.sesuaikanText}>Sesuaikan Jumlah</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.sectionRow}>
            <MaterialCommunityIcons name="basket-outline" size={20} color="#0052CC" />
            <Text style={styles.sectionTitle}>Rincian Pesanan</Text>
          </View>

          {baris.length === 0 && <Text style={styles.kosong}>Keranjang kosong.</Text>}

          {baris.map((b, i) => (
            <View key={b.id} style={[styles.itemRow, i > 0 && styles.itemRowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemNama}>{b.nama}</Text>
                <View style={styles.itemMeta}>
                  <Text style={styles.itemQty}>
                    <Text style={styles.itemQtyBold}>{b.jumlah}x</Text> @{b.harga}
                  </Text>
                  <View style={styles.tempPill}>
                    <Text style={styles.tempPillText}>{b.temp}</Text>
                  </View>
                </View>
              </View>
              <Text style={styles.itemTotal}>{rupiah(b.subtotal)}</Text>
            </View>
          ))}

          <View style={styles.divider} />
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Total Item</Text>
            <Text style={styles.sumValue}>{totalItem} pcs</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.grandLabel}>Total Pembayaran</Text>
            <Text style={styles.grandValue}>{rupiah(totalHarga)}</Text>
          </View>

          {/* [DITAMBAHKAN] Kotak info stok (Figma hal. 19) */}
          <View style={styles.infoBox}>
            <MaterialCommunityIcons name="information-outline" size={18} color="#1D4ED8" />
            <Text style={styles.infoText}>Stok akan otomatis terpotong dari inventaris setelah transaksi disimpan</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.sectionRow}>
            <MaterialCommunityIcons name="wallet-outline" size={20} color="#0052CC" />
            <Text style={styles.sectionTitle}>Metode Pembayaran</Text>
          </View>

          {metode === 'QRIS' && !payment && (
            <View style={styles.paymentBox}>
              <Text style={styles.sectionTitle}>Scan QRIS Resmi Frozzy</Text>
              <Text style={styles.sumLabel}>Total Pembayaran</Text>
              <Text style={styles.grandValue}>{rupiah(totalHarga)}</Text>
              <TouchableOpacity
                style={styles.qrImageWrap}
                onPress={() => setZoomQris(true)}
                activeOpacity={0.9}
              >
                <Image source={QRIS_RESMI} style={styles.qrImage} resizeMode="contain" />
                <View style={styles.zoomHintRow}>
                  <MaterialCommunityIcons name="magnify-plus-outline" size={15} color="#0052CC" />
                  <Text style={styles.zoomHintText}>Ketuk gambar untuk memperbesar QRIS</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.unduhQrisBtn, mengunduhQris && { opacity: 0.6 }]}
                onPress={handleUnduhQris}
                disabled={mengunduhQris}
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons name="download" size={18} color="#FFFFFF" />
                <Text style={styles.unduhQrisText}>
                  {mengunduhQris ? 'Mengunduh...' : 'Unduh QRIS'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.instruksi}>
                Minta pelanggan memindai QRIS di atas menggunakan aplikasi pembayaran yang mendukung QRIS, lalu pastikan pembayaran telah diterima sebelum menekan tombol konfirmasi.
              </Text>
            </View>
          )}
          {metode === 'Transfer' && !payment && <View style={styles.bankPicker}>
            <Text style={styles.sumLabel}>Bank Virtual Account</Text>
            {['bca', 'bni', 'bri', 'mandiri', 'permata'].map((b) => <TouchableOpacity key={b} style={[styles.bankBtn, bank === b && styles.metodeRowAktif]} onPress={() => setBank(b)}><Text>{b.toUpperCase()}</Text></TouchableOpacity>)}
          </View>}
          {payment && <View style={styles.paymentBox}>
            <Text style={styles.sectionTitle}>
              {metode === 'QRIS'
                ? 'Scan QRIS Resmi Frozzy'
                : String(payment.bank || bank).toLowerCase() === 'mandiri'
                  ? 'Mandiri Bill Payment'
                  : `Virtual Account ${String(payment.bank || bank).toUpperCase()}`}
            </Text>
            <Text style={styles.sumLabel}>Total Pembayaran</Text>
            <Text style={styles.grandValue}>{rupiah(payment.total)}</Text>
            <Text style={styles.sumLabel}>ID Transaksi {payment.order_id}</Text>
            {metode === 'QRIS' && (
              <>
                <TouchableOpacity
                  style={styles.qrImageWrap}
                  onPress={() => setZoomQris(true)}
                  activeOpacity={0.9}
                >
                  <Image source={QRIS_RESMI} style={styles.qrImage} resizeMode="contain" />
                  <View style={styles.zoomHintRow}>
                    <MaterialCommunityIcons name="magnify-plus-outline" size={15} color="#0052CC" />
                    <Text style={styles.zoomHintText}>Ketuk gambar untuk memperbesar QRIS</Text>
                  </View>
                </TouchableOpacity>
                <Text style={styles.instruksi}>
                  Minta pelanggan memindai QRIS ini dengan aplikasi pembayaran yang mendukung QRIS.
                </Text>
              </>
            )}
            {metode === 'Transfer' && payment.biller_code && (
              <Text style={styles.sumValue}>Kode Perusahaan (Biller): {payment.biller_code}</Text>
            )}
            {metode === 'Transfer' && payment.va_number && (
              <>
                <Text style={styles.va}>{payment.va_number}</Text>
                <TouchableOpacity onPress={() => Clipboard.setStringAsync(payment.va_number)}>
                  <Text style={styles.copy}>
                    {payment.biller_code ? 'Salin Kode Bayar' : 'Salin Nomor VA'}
                  </Text>
                </TouchableOpacity>
                <Text style={styles.instruksi}>
                  Minta pelanggan mentransfer sesuai nominal ke nomor Virtual Account di atas.
                </Text>
              </>
            )}
            {metode === 'Transfer' && !payment.va_number && (
              <Text style={styles.instruksiError}>
                Nomor Virtual Account belum tersedia pada respons Midtrans. Silakan buat pembayaran baru.
              </Text>
            )}
            {payment.expiry_time && (
              <Text style={styles.sumLabel}>Batas waktu: {formatWaktuMidtrans(payment.expiry_time)}</Text>
            )}
            <Text style={styles.pending}>
              Status: {statusAkhir || 'Pending'}
              {(!statusAkhir || statusAkhir === 'Pending') ? ' (Memperbarui otomatis...)' : ''}
            </Text>
            {(statusAkhir === 'Expired' || statusAkhir === 'Batal' || statusAkhir === 'Gagal') && (
              <TouchableOpacity
                style={styles.ubahBtn}
                onPress={() => {
                  sudahRedirectRef.current = false;
                  setPayment(null);
                  setStatusAkhir(null);
                }}
              >
                <Text style={styles.ubahText}>Buat Pembayaran Baru</Text>
              </TouchableOpacity>
            )}
          </View>}

          {!payment && METODE_PEMBAYARAN.map((m) => {
            const aktif = m.key === metode;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.metodeRow, aktif && styles.metodeRowAktif]}
                onPress={() => { setMetode(m.key); setPayment(null); setStatusAkhir(null); }}
                activeOpacity={0.8}
              >
                <View style={[styles.metodeIcon, aktif && { backgroundColor: '#0052CC' }]}>
                  <MaterialCommunityIcons name={m.icon} size={20} color={aktif ? '#FFFFFF' : '#0052CC'} />
                </View>
                <Text style={[styles.metodeLabel, aktif && { color: '#0052CC' }]}>{m.label}</Text>
                <MaterialCommunityIcons
                  name={aktif ? 'radiobox-marked' : 'radiobox-blank'}
                  size={22}
                  color={aktif ? '#0052CC' : '#94A3B8'}
                />
              </TouchableOpacity>
            );
          })}

          {/* [DITAMBAHKAN - FND-002] Pilih kanal penjualan (Toko / Online manual) */}
          {!payment && (
            <>
              <View style={styles.kanalWrap}>
                <Text style={styles.kanalLabel}>Nama Pembeli (Opsional)</Text>
                <View style={styles.pembeliBox}>
                  <MaterialCommunityIcons name="account-outline" size={18} color="#64748B" />
                  <TextInput
                    style={styles.pembeliInput}
                    placeholder="Kosongkan jika ingin disapa 'Kak'"
                    placeholderTextColor="#94A3B8"
                    value={namaPembeli}
                    onChangeText={setNamaPembeli}
                    maxLength={100}
                    editable={!memproses}
                  />
                  {namaPembeli.length > 0 && (
                    <TouchableOpacity onPress={() => setNamaPembeli('')}>
                      <MaterialCommunityIcons name="close-circle" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.kanalWrap}>
                <Text style={styles.kanalLabel}>Kanal Penjualan</Text>
                <View style={styles.kanalRow}>
                  {[
                    { key: 'Toko', label: 'Toko / Offline', icon: 'storefront-outline' },
                    { key: 'Online', label: 'Online (manual)', icon: 'cellphone-link' },
                  ].map((k) => {
                    const aktif = kanal === k.key;
                    return (
                      <TouchableOpacity
                        key={k.key}
                        style={[styles.kanalChip, aktif && styles.kanalChipActive]}
                        onPress={() => setKanal(k.key)}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons name={k.icon} size={16} color={aktif ? '#FFFFFF' : '#475569'} />
                        <Text style={[styles.kanalChipText, aktif && styles.kanalChipTextActive]}>{k.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={styles.kanalHint}>
                  Pesanan online dicatat manual. Integrasi marketplace otomatis tidak termasuk.
                </Text>
              </View>
            </>
          )}
        </View>

        <Text style={styles.catatan}>
          Total akhir dihitung ulang oleh server dari harga terbaru.
        </Text>
      </ScrollView>

      {!payment && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <TouchableOpacity
            style={[styles.bayarBtn, (memproses || baris.length === 0 || adaKurang) && { opacity: 0.55 }]}
            onPress={handleBayar}
            disabled={memproses || baris.length === 0 || adaKurang}
            activeOpacity={0.85}
          >
            <MaterialCommunityIcons name="content-save-outline" size={20} color="#FFFFFF" />
            <Text style={styles.bayarText}>
              {memproses
                ? 'Memproses...'
                : metode === 'Tunai'
                  ? `Simpan Transaksi ${rupiah(totalHarga)}`
                  : metode === 'QRIS'
                    ? `Konfirmasi Pembayaran QRIS ${rupiah(totalHarga)}`
                    : `Buat Pembayaran VA ${rupiah(totalHarga)}`}
            </Text>
          </TouchableOpacity>

          {/* [DITAMBAHKAN] Tombol Ubah Keranjang hanya tampil sebelum transaksi dibuat/dibayar */}
          <TouchableOpacity style={styles.ubahBtn} onPress={() => router.back()} disabled={memproses} activeOpacity={0.7}>
            <MaterialCommunityIcons name="pencil-outline" size={18} color="#0052CC" />
            <Text style={styles.ubahText}>Ubah Keranjang</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Modal perbesar QRIS agar mudah dipindai */}
      <Modal
        visible={zoomQris}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomQris(false)}
      >
        <View style={styles.zoomOverlay}>
          <View style={styles.zoomCard}>
            <View style={styles.zoomHeader}>
              <Text style={styles.zoomTitle}>QRIS Resmi Frozzy</Text>
              <TouchableOpacity
                onPress={() => setZoomQris(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialCommunityIcons name="close" size={24} color="#0F172A" />
              </TouchableOpacity>
            </View>
            <Text style={styles.zoomNominal}>{rupiah(payment ? payment.total : totalHarga)}</Text>
            <Image source={QRIS_RESMI} style={styles.zoomImage} resizeMode="contain" />
            <TouchableOpacity
              style={[styles.unduhQrisBtn, { marginTop: 12 }, mengunduhQris && { opacity: 0.6 }]}
              onPress={handleUnduhQris}
              disabled={mengunduhQris}
              activeOpacity={0.85}
            >
              <MaterialCommunityIcons name="download" size={18} color="#FFFFFF" />
              <Text style={styles.unduhQrisText}>
                {mengunduhQris ? 'Mengunduh...' : 'Unduh QRIS'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.zoomDesc}>
              Pindai kode QRIS ini menggunakan aplikasi pembayaran yang mendukung QRIS.
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingTop: 48, paddingBottom: 14,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  iconBtn: { width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  headerSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  scrollContent: { padding: 16, paddingBottom: 190 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  kosong: { fontSize: 13, color: '#64748B' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  itemRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  itemNama: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  itemMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  itemQty: { fontSize: 12, color: '#64748B' },
  itemQtyBold: { fontWeight: '700', color: '#0052CC' },
  tempPill: { backgroundColor: '#EBF2FF', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tempPillText: { fontSize: 10, fontWeight: '700', color: '#0052CC' },
  itemTotal: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  divider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 12 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sumLabel: { fontSize: 13, color: '#64748B' },
  sumValue: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  grandLabel: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  grandValue: { fontSize: 19, fontWeight: '700', color: '#0052CC' },
  infoBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EFF6FF',
    borderRadius: 10, borderWidth: 1, borderColor: '#DBEAFE', padding: 10, marginTop: 6,
  },
  infoText: { flex: 1, fontSize: 12, color: '#1E3A8A', lineHeight: 17 },
  metodeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12,
    borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 8,
  },
  metodeRowAktif: { borderColor: '#0052CC', backgroundColor: '#F5F9FF' },
  metodeIcon: {
    width: 38, height: 38, borderRadius: 10, backgroundColor: '#EBF2FF',
    justifyContent: 'center', alignItems: 'center',
  },
  metodeLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0F172A' },
  // [DITAMBAHKAN - FND-002] kanal penjualan
  kanalWrap: { marginTop: 16 },
  pembeliBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 44,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 12, backgroundColor: '#FFFFFF',
  },
  pembeliInput: { flex: 1, fontSize: 13, color: '#0F172A' },
  kanalLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 8 },
  kanalRow: { flexDirection: 'row', gap: 8 },
  kanalChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF',
    paddingVertical: 11, borderRadius: 12,
  },
  kanalChipActive: { backgroundColor: '#0052CC', borderColor: '#0052CC' },
  kanalChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  kanalChipTextActive: { color: '#FFFFFF' },
  kanalHint: { fontSize: 10, color: '#94A3B8', marginTop: 6, lineHeight: 14 },
  catatan: { fontSize: 11, color: '#64748B', lineHeight: 16, textAlign: 'center', paddingHorizontal: 12 },
  bankPicker: { marginBottom: 12 },
  bankBtn: { padding: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, marginTop: 6 },
  paymentBox: { alignItems: 'center', padding: 12, backgroundColor: '#EFF6FF', borderRadius: 12, marginBottom: 12, gap: 10 },
  va: { fontSize: 24, fontWeight: '700', letterSpacing: 2, color: '#0F172A' },
  copy: { color: '#0052CC', fontWeight: '700' },
  pending: { color: '#92400E', textAlign: 'center' },
  checkBtn: { backgroundColor: '#0052CC', padding: 12, borderRadius: 8 },
  checkText: { color: '#FFFFFF', fontWeight: '700' },
  instruksi: { fontSize: 12, color: '#1E3A8A', textAlign: 'center', lineHeight: 17 },
  instruksiError: { fontSize: 12, color: '#B91C1C', textAlign: 'center', lineHeight: 17 },
  qrImageWrap: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  qrImage: { width: '100%', height: 300, borderRadius: 8, backgroundColor: '#FFFFFF' },
  zoomHintRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  zoomHintText: { fontSize: 12, fontWeight: '600', color: '#0052CC' },
  unduhQrisBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0052CC',
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 10,
    width: '100%',
  },
  unduhQrisText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  zoomCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
  },
  zoomHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  zoomTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  zoomNominal: { fontSize: 18, fontWeight: '800', color: '#0052CC', marginBottom: 10 },
  zoomImage: { width: '100%', height: 420, backgroundColor: '#FFFFFF' },
  zoomDesc: { fontSize: 12, color: '#475569', textAlign: 'center', marginTop: 10, lineHeight: 17 },
  kurangCard: {
    backgroundColor: '#FEF2F2', borderRadius: 16, padding: 14,
    borderWidth: 1.5, borderColor: '#FCA5A5', marginBottom: 14,
  },
  kurangHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  kurangTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: '#B91C1C' },
  defisitBadge: { backgroundColor: '#B91C1C', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  defisitText: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
  kurangDesc: { fontSize: 12, color: '#7F1D1D', lineHeight: 17, marginBottom: 10 },
  kurangItem: {
    backgroundColor: '#FFFFFF', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#FECACA', marginBottom: 8,
  },
  kurangNama: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  kurangRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  kurangLabel: { fontSize: 12, color: '#64748B' },
  kurangValue: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  sesuaikanBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0052CC', height: 46, borderRadius: 12, marginTop: 4,
  },
  sesuaikanText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#FFFFFF',
    paddingHorizontal: 16, paddingTop: 12, gap: 10,
    borderTopWidth: 1, borderTopColor: '#E2E8F0', elevation: 10,
  },
  bayarBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0052CC', height: 50, borderRadius: 12,
  },
  bayarText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  ubahBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#FFFFFF', height: 46, borderRadius: 12, borderWidth: 1, borderColor: '#CBD5E1',
  },
  ubahText: { fontSize: 14, fontWeight: '700', color: '#0052CC' },
});