// app/(app)/barang-masuk.js
// [DITAMBAHKAN - FND-005] Halaman Restock / Barang Masuk (khusus Pemilik).
// - Pilih produk, lihat stok saat ini
// - Input jumlah masuk, keterangan, tanggal
// - Simpan ke backend; stok bertambah otomatis
// - Tab riwayat barang masuk
import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Modal, ActivityIndicator, RefreshControl, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useProducts } from '../../context/ProductContext';
import {
  ambilProdukUntukRestock,
  catatBarangMasuk,
  ambilRiwayatBarangMasuk,
} from '../../services/barangMasukService';

function formatTanggalWib(iso) {
  if (!iso) return '-';
  const d = new Date(new Date(iso).getTime() + 7 * 60 * 60 * 1000);
  const dua = (n) => String(n).padStart(2, '0');
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d.getUTCDate()} ${bulan[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${dua(d.getUTCHours())}:${dua(d.getUTCMinutes())}`;
}

export default function BarangMasukScreen() {
  const { token, user } = useAuth();
  const { refresh: refreshProduk } = useProducts();

  const [tab, setTab] = useState('form'); // form | riwayat
  const [daftarProduk, setDaftarProduk] = useState([]);
  const [riwayat, setRiwayat] = useState([]);
  const [loading, setLoading] = useState(true);
  const [memuatUlang, setMemuatUlang] = useState(false);

  // Form state
  const [produkTerpilih, setProdukTerpilih] = useState(null);
  const [modalProduk, setModalProduk] = useState(false);
  const [jumlah, setJumlah] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  const boleh = user?.role === 'Pemilik';

  const muat = useCallback(async () => {
    if (!token) return;
    try {
      const [produk, riw] = await Promise.all([
        ambilProdukUntukRestock(token),
        ambilRiwayatBarangMasuk(token, 100),
      ]);
      setDaftarProduk(produk || []);
      setRiwayat(riw || []);
    } catch (e) {
      console.log('Gagal memuat barang masuk:', e.message);
    } finally {
      setLoading(false);
      setMemuatUlang(false);
    }
  }, [token]);

  useEffect(() => {
    // Pemuatan data async: setState terjadi di dalam callback promise, bukan render.
    // Aturan react-hooks/set-state-in-effect menghasilkan false positive untuk pola ini
    // dan sudah ada pada file lain (ProductContext/TransaksiContext) dengan pola sama.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muat();
  }, [muat]);

  const simpan = async () => {
    if (!produkTerpilih) {
      Alert.alert('Produk belum dipilih', 'Silakan pilih produk terlebih dahulu.');
      return;
    }
    const jml = parseInt(String(jumlah).replace(/\D/g, ''), 10);
    if (!jml || jml <= 0) {
      Alert.alert('Jumlah tidak valid', 'Jumlah masuk harus bilangan bulat lebih dari 0.');
      return;
    }
    setMenyimpan(true);
    try {
      const hasil = await catatBarangMasuk(token, {
        id_produk: produkTerpilih.id_produk,
        jumlah_masuk: jml,
        keterangan: keterangan || undefined,
      });
      Alert.alert(
        'Barang masuk tersimpan',
        `${hasil.nama_produk}: stok ${hasil.stok_sebelum} → ${hasil.stok_sesudah}.`
      );
      // Reset form
      setJumlah('');
      setKeterangan('');
      setProdukTerpilih(null);
      refreshProduk();
      setTab('riwayat');
      muat();
    } catch (e) {
      Alert.alert('Gagal menyimpan', e?.message || 'Terjadi kesalahan.');
    } finally {
      setMenyimpan(false);
    }
  };

  if (!boleh) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }]}>
        <MaterialCommunityIcons name="lock-outline" size={48} color="#94A3B8" />
        <Text style={styles.deniedTitle}>Khusus Pemilik</Text>
        <Text style={styles.deniedText}>Hanya Pemilik usaha yang dapat mencatat barang masuk.</Text>
        <TouchableOpacity style={styles.deniedBtn} onPress={() => router.back()}>
          <Text style={styles.deniedBtnText}>Kembali</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialCommunityIcons name="arrow-left" size={22} color="#0052CC" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Barang Masuk</Text>
          <Text style={styles.headerSub}>Restock persediaan freezer</Text>
        </View>
      </View>

      {/* Tab */}
      <View style={styles.tabRow}>
        <TouchableOpacity style={[styles.tab, tab === 'form' && styles.tabActive]} onPress={() => setTab('form')}>
          <Text style={[styles.tabText, tab === 'form' && styles.tabTextActive]}>Catat Baru</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'riwayat' && styles.tabActive]} onPress={() => setTab('riwayat')}>
          <Text style={[styles.tabText, tab === 'riwayat' && styles.tabTextActive]}>Riwayat</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#0052CC" /></View>
      ) : tab === 'form' ? (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Pilih produk */}
          <Text style={styles.label}>Produk</Text>
          <TouchableOpacity style={styles.selectBox} onPress={() => setModalProduk(true)}>
            <View style={{ flex: 1 }}>
              {produkTerpilih ? (
                <>
                  <Text style={styles.selectValue}>{produkTerpilih.nama_produk}</Text>
                  <Text style={styles.selectSub}>
                    Stok saat ini: {produkTerpilih.stok_terakhir} pcs
                  </Text>
                </>
              ) : (
                <Text style={styles.selectPlaceholder}>Pilih produk...</Text>
              )}
            </View>
            <MaterialCommunityIcons name="chevron-down" size={22} color="#64748B" />
          </TouchableOpacity>

          {produkTerpilih && (
            <View style={styles.stokInfo}>
              <MaterialCommunityIcons name="archive-outline" size={18} color="#0052CC" />
              <Text style={styles.stokInfoText}>
                Stok sekarang <Text style={{ fontWeight: '700' }}>{produkTerpilih.stok_terakhir} pcs</Text>
                {jumlah && parseInt(jumlah, 10) > 0
                  ? ` → menjadi ${produkTerpilih.stok_terakhir + parseInt(jumlah, 10)} pcs`
                  : ''}
              </Text>
            </View>
          )}

          {/* Jumlah */}
          <Text style={styles.label}>Jumlah Masuk (pcs)</Text>
          <TextInput
            style={styles.input}
            value={jumlah}
            onChangeText={(t) => setJumlah(t.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor="#94A3B8"
          />

          {/* Keterangan */}
          <Text style={styles.label}>Keterangan (opsional)</Text>
          <TextInput
            style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
            value={keterangan}
            onChangeText={setKeterangan}
            placeholder="Contoh: Kiriman dari supplier, nomor DO #123"
            placeholderTextColor="#94A3B8"
            multiline
          />

          <View style={styles.petugasRow}>
            <MaterialCommunityIcons name="account-outline" size={16} color="#64748B" />
            <Text style={styles.petugasText}>Dicatat oleh: {user?.nama || '-'}</Text>
          </View>

          <TouchableOpacity style={styles.simpanBtn} onPress={simpan} disabled={menyimpan} activeOpacity={0.85}>
            {menyimpan ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <MaterialCommunityIcons name="content-save-outline" size={20} color="#FFFFFF" />
                <Text style={styles.simpanText}>Simpan Barang Masuk</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={memuatUlang} onRefresh={() => { setMemuatUlang(true); muat(); }} />}
        >
          {riwayat.length === 0 ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="tray-arrow-down" size={44} color="#94A3B8" />
              <Text style={styles.emptyText}>Belum ada riwayat barang masuk.</Text>
            </View>
          ) : (
            riwayat.map((r) => (
              <View key={r.id_masuk} style={styles.riwayatCard}>
                <View style={styles.riwayatTop}>
                  <View style={styles.riwayatIconBox}>
                    <MaterialCommunityIcons name="plus" size={18} color="#15803D" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.riwayatNama} numberOfLines={1}>{r.nama_produk}</Text>
                    <Text style={styles.riwayatTanggal}>{formatTanggalWib(r.tgl_masuk)}</Text>
                  </View>
                  <Text style={styles.riwayatJumlah}>+{r.jumlah_masuk}</Text>
                </View>
                <View style={styles.riwayatBottom}>
                  <Text style={styles.riwayatStok}>
                    Stok {r.stok_sebelum} → {r.stok_sesudah}
                  </Text>
                  <Text style={styles.riwayatPetugas}>oleh {r.petugas}</Text>
                </View>
                {!!r.keterangan && <Text style={styles.riwayatKet}>{r.keterangan}</Text>}
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Modal pilih produk */}
      <Modal visible={modalProduk} transparent animationType="slide" onRequestClose={() => setModalProduk(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pilih Produk</Text>
              <TouchableOpacity onPress={() => setModalProduk(false)}>
                <MaterialCommunityIcons name="close" size={22} color="#334155" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {daftarProduk.map((p) => (
                <TouchableOpacity
                  key={p.id_produk}
                  style={styles.modalItem}
                  onPress={() => { setProdukTerpilih(p); setModalProduk(false); }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalItemName} numberOfLines={1}>{p.nama_produk}</Text>
                    <Text style={styles.modalItemSub}>{p.barcode} · {p.nama_lokasi || '-'}</Text>
                  </View>
                  <Text style={styles.modalItemStok}>{p.stok_terakhir} pcs</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingTop: 48, paddingBottom: 14,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  iconBtn: { width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  headerSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  tabRow: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  tab: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  tabActive: { backgroundColor: '#0052CC' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#FFFFFF' },
  scroll: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 8, marginTop: 14 },
  selectBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14,
  },
  selectValue: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  selectSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  selectPlaceholder: { fontSize: 14, color: '#94A3B8' },
  stokInfo: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#EBF2FF', borderRadius: 10, padding: 12, marginTop: 10,
  },
  stokInfoText: { fontSize: 12, color: '#0052CC', flex: 1 },
  input: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13,
    fontSize: 14, color: '#0F172A',
  },
  petugasRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 },
  petugasText: { fontSize: 12, color: '#64748B' },
  simpanBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0052CC', borderRadius: 12, paddingVertical: 15, marginTop: 22,
  },
  simpanText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: 60 },
  emptyText: { marginTop: 12, fontSize: 13, color: '#64748B' },
  riwayatCard: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: '#E2E8F0',
  },
  riwayatTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  riwayatIconBox: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: '#DCFCE7',
    justifyContent: 'center', alignItems: 'center',
  },
  riwayatNama: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  riwayatTanggal: { fontSize: 11, color: '#64748B', marginTop: 2 },
  riwayatJumlah: { fontSize: 16, fontWeight: '800', color: '#15803D' },
  riwayatBottom: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9',
  },
  riwayatStok: { fontSize: 12, fontWeight: '600', color: '#334155' },
  riwayatPetugas: { fontSize: 11, color: '#64748B' },
  riwayatKet: { fontSize: 12, color: '#64748B', marginTop: 8, fontStyle: 'italic' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, paddingBottom: 34,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  modalItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: '#F1F5F9',
  },
  modalItemName: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  modalItemSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  modalItemStok: { fontSize: 13, fontWeight: '700', color: '#0052CC' },
  deniedTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginTop: 12 },
  deniedText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  deniedBtn: { backgroundColor: '#0052CC', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28 },
  deniedBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
