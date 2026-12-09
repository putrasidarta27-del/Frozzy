import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTransaksi } from '../../context/TransaksiContext';
import { bagikanStrukPdf, cetakStruk, bisaBagikanStruk, ambilNamaPembeli } from '../../utils/struk'; // [DITAMBAHKAN - Fitur Share Struk]
import ModalWhatsAppStruk from '../../components/ModalWhatsAppStruk';
import { useState, useEffect } from 'react'; // [DITAMBAHKAN - Fitur Share Struk]

const rupiah = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;

export default function PenjualanSuksesScreen() {
  const params = useLocalSearchParams();
  const { transaksiList, ambilDetail } = useTransaksi();
  const insets = useSafeAreaInsets();

  // [DITAMBAHKAN - Fitur Share Struk] status tombol supaya tidak ditekan dua kali
  const [sedangBagikan, setSedangBagikan] = useState(false);
  const [sedangCetak, setSedangCetak] = useState(false);
  // [DITAMBAHKAN - Fitur Share Struk] apakah share sheet tersedia di perangkat ini
  const [bisaBerbagi, setBisaBerbagi] = useState(false);
  const [modalWaVisible, setModalWaVisible] = useState(false);

  // Transaksi yang baru dibuat ada di urutan teratas daftar
  const trxRingkas = transaksiList.find((t) => t.id === params.id) || transaksiList[0];

  // [DITAMBAHKAN - Fitur Share Struk] Daftar riwayat tidak membawa rincian item,
  // sehingga detail diambil dulu agar struk memuat produk, qty, dan lokasi rak.
  // [DIUBAH] Memakai inisialisasi useState (bukan setState di dalam effect) agar
  // tidak memicu cascading render; daftar yang sudah punya items dipakai langsung.
  const [trxDetail, setTrxDetail] = useState(() =>
    trxRingkas?.items?.length ? trxRingkas : null
  );

  useEffect(() => {
    let aktif = true;
    if (!trxRingkas?.idTransaksi || trxRingkas.items?.length) return undefined;
    // setState dipanggil dari callback async (bukan langsung di body effect).
    ambilDetail(trxRingkas.idTransaksi)
      .then((d) => { if (aktif) setTrxDetail(d); })
      .catch(() => { if (aktif) setTrxDetail(trxRingkas); });
    return () => { aktif = false; };
  }, [trxRingkas?.idTransaksi]);

  const trx = trxDetail || trxRingkas;

  // [DITAMBAHKAN - Fitur Share Struk] Cek sekali apakah perangkat mendukung
  // share sheet. Di web berbagi file lokal tidak didukung (dokumentasi Expo),
  // jadi tombol Bagikan hanya muncul bila benar-benar bisa dipakai.
  useEffect(() => {
    let aktif = true;
    bisaBagikanStruk()
      .then((bisa) => { if (aktif) setBisaBerbagi(bisa); })
      .catch(() => { if (aktif) setBisaBerbagi(false); });
    return () => { aktif = false; };
  }, []);

  // [DITAMBAHKAN] Data stok sebelum -> sesudah, dikirim dari layar pembayaran (Figma hal. 20)
  let stokBerubah = [];
  try {
    stokBerubah = JSON.parse(params.stok || '[]');
  } catch {
    stokBerubah = [];
  }

  // [DIUBAH - Fitur Share Struk] Satu sumber struk: utils/struk.js (dipakai
  // juga oleh layar detail transaksi), lalu dibuka share sheet native Android/iOS.
  const bagikanStruk = async () => {
    if (!trx) {
      Alert.alert('Gagal', 'Data transaksi tidak ditemukan.');
      return;
    }
    if (sedangBagikan) return;
    setSedangBagikan(true);
    try {
      const hasil = await bagikanStrukPdf(trx);
      if (!hasil.ok) Alert.alert('Gagal membagikan struk', hasil.pesan || 'Struk gagal dibuat.');
      else if (!hasil.dibagikan && hasil.pesan) Alert.alert('Berbagi tidak tersedia', hasil.pesan);
    } catch (error) {
      console.error('Gagal membagikan struk:', error);
      Alert.alert('Gagal membagikan struk', error?.message || String(error));
    } finally {
      setSedangBagikan(false);
    }
  };

  // [DITAMBAHKAN - Fitur Share Struk] Cetak / simpan PDF lewat dialog print sistem
  const cetakStrukSekarang = async () => {
    if (!trx || sedangCetak) return;
    setSedangCetak(true);
    try {
      const hasil = await cetakStruk(trx);
      if (!hasil.ok) Alert.alert('Gagal mencetak', hasil.pesan || 'Struk gagal dicetak.');
    } finally {
      setSedangCetak(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.successOuter}>
          <View style={styles.successMiddle}>
            <View style={styles.successInner}>
              <MaterialCommunityIcons name="check" size={38} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <Text style={styles.title}>Transaksi Berhasil Disimpan</Text>
        <Text style={styles.subtitle}>Transaksi tersimpan di database dan stok produk sudah dikurangi.</Text>

        {trx && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.kode}>{trx.id}</Text>
              <View style={styles.badge}>
                <View style={styles.dot} />
                <Text style={styles.badgeText}>Berhasil</Text>
              </View>
            </View>
            <Text style={styles.waktu}>{trx.tanggalPendek}, {trx.jam} WIB</Text>

            <View style={styles.divider} />

            {trx.items.map((it, i) => (
              <View key={it.sku + i} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemNama}>{it.nama}</Text>
                  <Text style={styles.itemQty}>{it.qty}x @{rupiah(it.harga)}</Text>
                </View>
                <Text style={styles.itemTotal}>{rupiah(it.subtotal)}</Text>
              </View>
            ))}

            <View style={styles.divider} />

            <View style={styles.rowBetween}>
              <Text style={styles.label}>Pembeli</Text>
              <Text style={styles.value}>{ambilNamaPembeli(trx)}</Text>
            </View>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Text style={styles.label}>Metode Pembayaran</Text>
              <Text style={styles.value}>{trx.metode}</Text>
            </View>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Text style={styles.label}>Total Item</Text>
              <Text style={styles.value}>{trx.jumlahItem} pcs</Text>
            </View>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Text style={styles.grandLabel}>Total Transaksi</Text>
              <Text style={styles.grandValue}>{rupiah(trx.total)}</Text>
            </View>
          </View>
        )}

        {/* [DITAMBAHKAN] Rincian pengurangan stok */}
        {stokBerubah.length > 0 && (
          <View style={styles.stokCard}>
            <View style={styles.stokHeader}>
              <MaterialCommunityIcons name="archive-check-outline" size={20} color="#15803D" />
              <Text style={styles.stokTitle}>Stok Berhasil Dikurangi Otomatis</Text>
            </View>
            {stokBerubah.map((s, i) => (
              <View key={s.nama + i} style={styles.stokRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stokNama}>{s.nama}</Text>
                  <Text style={styles.stokAngka}>
                    {s.sebelum} {'â†’'} <Text style={styles.stokBaru}>{s.sesudah} pcs</Text>
                  </Text>
                </View>
                <View style={styles.minusBadge}>
                  <Text style={styles.minusText}>-{s.jumlah}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {trx && (
          <TouchableOpacity
            style={styles.waBtn}
            onPress={() => setModalWaVisible(true)}
            activeOpacity={0.85}
          >
            <MaterialCommunityIcons name="whatsapp" size={21} color="#FFFFFF" />
            <Text style={styles.primaryText}>Kirim Struk via WhatsApp</Text>
          </TouchableOpacity>
        )}
        {trx && (
          <View style={styles.shareRow}>
            {bisaBerbagi && (
              <TouchableOpacity
                style={[styles.pdfBtn, { flex: 1 }]}
                onPress={bagikanStruk}
                disabled={sedangBagikan}
                activeOpacity={0.85}
              >
                {sedangBagikan ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <MaterialCommunityIcons name="share-variant" size={20} color="#FFFFFF" />
                )}
                <Text style={styles.primaryText}>{sedangBagikan ? 'Menyiapkan...' : 'Bagikan PDF'}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.outlineBtn, { flex: 1 }]}
              onPress={cetakStrukSekarang}
              disabled={sedangCetak}
              activeOpacity={0.7}
            >
              {sedangCetak ? (
                <ActivityIndicator size="small" color="#0052CC" />
              ) : (
                <MaterialCommunityIcons name="printer-outline" size={20} color="#0052CC" />
              )}
              <Text style={styles.outlineText}>Cetak / PDF</Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace('/(app)/penjualan')} activeOpacity={0.85}>
          <MaterialCommunityIcons name="plus-circle-outline" size={20} color="#FFFFFF" />
          <Text style={styles.primaryText}>Transaksi Baru</Text>
        </TouchableOpacity>

        {/* [DITAMBAHKAN] Lihat Detail Transaksi (Figma hal. 20) */}
        {trx && (
          <TouchableOpacity
            style={styles.outlineBtn}
            onPress={() => router.push({ pathname: '/(app)/detail-transaksi', params: { id: trx.id } })}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="receipt-text-outline" size={20} color="#0052CC" />
            <Text style={styles.outlineText}>Lihat Detail Transaksi</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.replace('/(app)/beranda')} activeOpacity={0.7}>
          <MaterialCommunityIcons name="home-outline" size={20} color="#475569" />
          <Text style={styles.secondaryText}>Kembali ke Beranda</Text>
        </TouchableOpacity>
      </View>

      <ModalWhatsAppStruk
        visible={modalWaVisible}
        trx={trx}
        onClose={() => setModalWaVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 320 },
  successOuter: {
    width: 120, height: 120, borderRadius: 60, backgroundColor: '#E6F9EF',
    justifyContent: 'center', alignItems: 'center', marginBottom: 24,
  },
  successMiddle: {
    width: 92, height: 92, borderRadius: 46, backgroundColor: '#BBF7D0',
    justifyContent: 'center', alignItems: 'center',
  },
  successInner: {
    width: 68, height: 68, borderRadius: 34, backgroundColor: '#15803D',
    justifyContent: 'center', alignItems: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A', textAlign: 'center', marginBottom: 6 },
  subtitle: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 24, paddingHorizontal: 20 },
  card: {
    width: '100%', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kode: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#16A34A' },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#15803D' },
  waktu: { fontSize: 12, color: '#64748B', marginTop: 4 },
  divider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 12 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  itemNama: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  itemQty: { fontSize: 12, color: '#64748B', marginTop: 2 },
  itemTotal: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 13, color: '#64748B' },
  value: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  grandLabel: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  grandValue: { fontSize: 19, fontWeight: '700', color: '#0052CC' },
  stokCard: {
    width: '100%', backgroundColor: '#F0FDF4', borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: '#BBF7D0',
  },
  stokHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  stokTitle: { fontSize: 14, fontWeight: '700', color: '#15803D' },
  stokRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF',
    borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#DCFCE7', marginBottom: 8,
  },
  stokNama: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  stokAngka: { fontSize: 12, color: '#64748B', marginTop: 3 },
  stokBaru: { fontWeight: '700', color: '#0052CC' },
  minusBadge: { backgroundColor: '#FEE2E2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  minusText: { fontSize: 12, fontWeight: '700', color: '#B91C1C' },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#F8FAFC',
    paddingHorizontal: 20, paddingTop: 12, gap: 10,
  },
  waBtn: {
    flexDirection: 'row',
    backgroundColor: '#16A34A',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareRow: { flexDirection: 'row', gap: 10 },
  pdfBtn: {
    flexDirection: 'row',
    backgroundColor: '#15803D',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },  primaryBtn: {
    flexDirection: 'row', backgroundColor: '#0052CC', paddingVertical: 15, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  outlineBtn: {
    flexDirection: 'row', backgroundColor: '#FFFFFF', paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#0052CC',
  },
  outlineText: { color: '#0052CC', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row', paddingVertical: 10, alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  secondaryText: { color: '#475569', fontSize: 13, fontWeight: '600' },
});
