import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, RefreshControl } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import BottomNav from '../../components/BottomNav';
// [DIUBAH] Data contoh tidak dipakai lagi, diganti data dari server
// import { daftarTransaksi, formatRupiah, hitungTotal, hitungItem } from '../../data/transaksiData';
import { useAuth } from '../../context/AuthContext';
import { useTransaksi } from '../../context/TransaksiContext'; // [DIUBAH] data dari server

const filterTabs = [
  { key: 'semua', label: 'Semua' },
  { key: 'hari-ini', label: 'Hari Ini' },
  { key: 'minggu-ini', label: 'Minggu Ini' },
];

// [DITAMBAHKAN - FND-006] Pilihan filter lanjutan
const OPSI_STATUS = ['Semua Status', 'Lunas', 'Pending', 'Batal', 'Expired', 'Gagal'];
const OPSI_KANAL = ['Semua Kanal', 'Toko', 'Online'];
const OPSI_METODE = ['Semua Metode', 'Tunai', 'QRIS', 'Transfer'];

// [DITAMBAHKAN] Tanggal WIB (UTC+7) berbentuk 'YYYY-MM-DD'; selisihHari = mundur berapa hari
const kunciWib = (selisihHari = 0) => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000 - selisihHari * 24 * 60 * 60 * 1000);
  const dua = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${dua(d.getUTCMonth() + 1)}-${dua(d.getUTCDate())}`;
};
const formatRupiah = (angka) => `Rp${Number(angka).toLocaleString('id-ID')}`; // [DITAMBAHKAN]

export default function TransaksiScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('semua');

  // [DITAMBAHKAN - FND-006] State filter lanjutan
  const [modalFilter, setModalFilter] = useState(false);
  const [filterStatus, setFilterStatus] = useState('Semua Status');
  const [filterKanal, setFilterKanal] = useState('Semua Kanal');
  const [filterMetode, setFilterMetode] = useState('Semua Metode');

  const adaFilterAktif = filterStatus !== 'Semua Status' || filterKanal !== 'Semua Kanal' || filterMetode !== 'Semua Metode';

  // [DIUBAH] Data dari server; chip periode sekarang benar-benar menyaring
  const { token } = useAuth();
  const { transaksiList, loading, error, refresh } = useTransaksi();

  useFocusEffect(
    useCallback(() => {
      if (token) refresh();
    }, [token, refresh])
  );
  const hariIni = kunciWib(0);
  const batasMinggu = kunciWib(6);
  const filteredTransaksi = transaksiList.filter((trx) => {
    const cocokKode = trx.id.toLowerCase().includes(searchQuery.toLowerCase());
    const cocokPeriode =
      activeFilter === 'hari-ini'
        ? trx.kunciTanggal === hariIni
        : activeFilter === 'minggu-ini'
        ? trx.kunciTanggal >= batasMinggu
        : true;
    // [DITAMBAHKAN - FND-006] filter lanjutan
    const cocokStatus = filterStatus === 'Semua Status' || (trx.status || 'Lunas') === filterStatus;
    const cocokKanal = filterKanal === 'Semua Kanal' || (trx.kanal || 'Toko') === filterKanal;
    const cocokMetode = filterMetode === 'Semua Metode' || trx.metode === filterMetode;
    return cocokKode && cocokPeriode && cocokStatus && cocokKanal && cocokMetode;
  });

  const resetSemuaFilter = () => {
    setFilterStatus('Semua Status');
    setFilterKanal('Semua Kanal');
    setFilterMetode('Semua Metode');
  };

  const adaFilterTampilan =
    searchQuery.trim() !== '' ||
    activeFilter !== 'semua' ||
    adaFilterAktif;

  return (
    <View style={styles.container}>
      {/* Header Atas */}
      <View style={styles.header}>
        <View style={styles.logoArea}>
          <View style={styles.logoIconBox}>
            <MaterialCommunityIcons name="snowflake" size={20} color="#0052CC" />
          </View>
          <Text style={styles.headerTitle}>Riwayat Transaksi</Text>
        </View>

        <View style={styles.syncPill}>
          {/* [DIUBAH] ikon dan teks sesuai kenyataan: data dari database */}
          <MaterialCommunityIcons name="database-check" size={14} color="#0052CC" />
          <Text style={styles.syncText}>Database</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
      >
        {/* Kolom Pencarian & Tombol Filter */}
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <MaterialCommunityIcons name="magnify" size={20} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari nomor transaksi TRX..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="characters"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearButton}>
                <MaterialCommunityIcons name="close" size={14} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[styles.filterButton, adaFilterAktif && styles.filterButtonActive]}
            onPress={() => setModalFilter(true)}
          >
            <MaterialCommunityIcons name="tune-variant" size={20} color={adaFilterAktif ? '#FFFFFF' : '#334155'} />
          </TouchableOpacity>
        </View>

        {/* [DITAMBAHKAN - FND-006] Penanda filter aktif + reset cepat */}
        {adaFilterAktif && (
          <View style={styles.filterAktifRow}>
            <MaterialCommunityIcons name="filter-variant" size={13} color="#0052CC" />
            <Text style={styles.filterAktifText} numberOfLines={1}>
              {[filterStatus, filterKanal, filterMetode].filter((v) => !v.startsWith('Semua')).join(' · ') || 'Filter aktif'}
            </Text>
            <TouchableOpacity onPress={resetSemuaFilter} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.filterResetText}>Reset</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Chip Periode */}
        <View style={styles.chipRow}>
          {filterTabs.map((tab) => {
            const aktif = tab.key === activeFilter;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.chip, aktif && styles.chipActive]}
                onPress={() => setActiveFilter(tab.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.chipText, aktif && styles.chipTextActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Judul Seksi */}
        <View style={styles.sectionRow}>
          {/* [DIUBAH] Sebelumnya tulisan tetap "HARI INI (24 SEP 2025)" */}
          <Text style={styles.sectionTitle}>
            {activeFilter === 'hari-ini' ? 'HARI INI' : activeFilter === 'minggu-ini' ? '7 HARI TERAKHIR' : 'SEMUA TRANSAKSI'}
          </Text>
          <Text style={styles.sectionCount}>{filteredTransaksi.length} Transaksi</Text>
        </View>

        {/* Daftar Transaksi */}
        {error ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="cloud-alert-outline" size={46} color="#DC2626" />
            <Text style={styles.emptyTitle}>Gagal memuat riwayat</Text>
            <Text style={styles.emptySubtitle}>{error}</Text>
            <TouchableOpacity style={styles.resetButton} onPress={refresh} activeOpacity={0.8}>
              <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.resetButtonText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        ) : filteredTransaksi.length > 0 ? (
          filteredTransaksi.map((trx) => (
            <TouchableOpacity
              key={trx.id}
              style={styles.trxCard}
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: '/(app)/detail-transaksi', params: { id: trx.id } })}
            >
              <View style={styles.trxTopRow}>
                <View style={styles.trxIconBox}>
                  <MaterialCommunityIcons name="receipt-text-outline" size={22} color="#0052CC" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.trxCode}>{trx.id}</Text>
                  <Text style={styles.trxDate}>{trx.tanggalPendek}, {trx.jam} WIB</Text>
                </View>
                <View style={[styles.successBadge, trx.status && trx.status !== 'Lunas' && styles.pendingBadge]}>
                  <Text style={[styles.successText, trx.status && trx.status !== 'Lunas' && { color: '#B45309' }]}>{trx.status || 'Lunas'}</Text>
                </View>
              </View>

              <View style={styles.trxBottomRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.trxLabel}>{trx.metode}{trx.orderIdMidtrans ? ` · ${trx.orderIdMidtrans}` : ''}</Text>
                  <Text style={styles.trxItems} numberOfLines={1}>
                    {/* [DIUBAH] Sebelumnya hitungItem(trx); sekarang langsung dari server */}
                    {trx.jumlahItem} item{trx.namaPembeli ? ` · ${trx.namaPembeli}` : ''}
                  </Text>
                </View>
                <View style={styles.totalBox}>
                  <Text style={styles.trxLabel}>Total Tagihan</Text>
                  {/* [DIUBAH] Sebelumnya hitungTotal(trx); sekarang langsung dari server */}
                  <Text style={styles.trxTotal}>{formatRupiah(trx.total)}</Text>
                </View>
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons
              name={adaFilterTampilan ? 'receipt-text-remove-outline' : 'database-off-outline'}
              size={46}
              color="#94A3B8"
            />
            <Text style={styles.emptyTitle}>
              {adaFilterTampilan ? 'Transaksi tidak ditemukan' : 'Belum ada transaksi'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {adaFilterTampilan
                ? 'Periksa kembali nomor transaksi atau filter yang dipilih.'
                : 'Belum ada transaksi pelanggan yang tersimpan di database.'}
            </Text>
            <TouchableOpacity
              style={styles.resetButton}
              onPress={() => {
                setSearchQuery('');
                setActiveFilter('semua');
                resetSemuaFilter();
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.resetButtonText}>Reset Pencarian</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Catatan Bawah */}
        {filteredTransaksi.length > 0 && (
          <View style={styles.notePill}>
            <MaterialCommunityIcons name="lock-outline" size={13} color="#475569" />
            {/* [DIUBAH] Sebelumnya "tersimpan di perangkat" */}
            <Text style={styles.noteText}>Semua transaksi tersimpan di database</Text>
          </View>
        )}
      </ScrollView>

      {/* [DITAMBAHKAN - FND-006] Modal filter lanjutan */}
      <Modal visible={modalFilter} transparent animationType="slide" onRequestClose={() => setModalFilter(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filter Lanjutan</Text>
              <TouchableOpacity onPress={() => setModalFilter(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <MaterialCommunityIcons name="close" size={22} color="#334155" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>Status Pembayaran</Text>
            <View style={styles.opsiWrap}>
              {OPSI_STATUS.map((o) => (
                <TouchableOpacity
                  key={o}
                  style={[styles.opsiChip, filterStatus === o && styles.opsiChipActive]}
                  onPress={() => setFilterStatus(o)}
                >
                  <Text style={[styles.opsiChipText, filterStatus === o && styles.opsiChipTextActive]}>{o}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.modalLabel}>Kanal Penjualan</Text>
            <View style={styles.opsiWrap}>
              {OPSI_KANAL.map((o) => (
                <TouchableOpacity
                  key={o}
                  style={[styles.opsiChip, filterKanal === o && styles.opsiChipActive]}
                  onPress={() => setFilterKanal(o)}
                >
                  <Text style={[styles.opsiChipText, filterKanal === o && styles.opsiChipTextActive]}>{o}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.modalLabel}>Metode Pembayaran</Text>
            <View style={styles.opsiWrap}>
              {OPSI_METODE.map((o) => (
                <TouchableOpacity
                  key={o}
                  style={[styles.opsiChip, filterMetode === o && styles.opsiChipActive]}
                  onPress={() => setFilterMetode(o)}
                >
                  <Text style={[styles.opsiChipText, filterMetode === o && styles.opsiChipTextActive]}>{o}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalResetBtn} onPress={resetSemuaFilter}>
                <Text style={styles.modalResetText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalApplyBtn} onPress={() => setModalFilter(false)}>
                <Text style={styles.modalApplyText}>Terapkan</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Navigasi Menu Bawah */}
      <BottomNav active="transaksi" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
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
  logoArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoIconBox: {
    width: 36,
    height: 36,
    backgroundColor: '#EBF2FF',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EBF2FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  syncText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0052CC',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 120,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    height: 46,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
  },
  clearButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterButton: {
    width: 46,
    height: 46,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterButtonActive: {
    backgroundColor: '#0052CC',
    borderColor: '#0052CC',
  },
  filterAktifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EBF2FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 12,
  },
  filterAktifText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#0052CC',
  },
  filterResetText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0052CC',
    textDecorationLine: 'underline',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 34,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 16,
    marginBottom: 8,
  },
  opsiWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  opsiChip: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  opsiChipActive: {
    backgroundColor: '#0052CC',
    borderColor: '#0052CC',
  },
  opsiChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  opsiChipTextActive: {
    color: '#FFFFFF',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
  },
  modalResetBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  modalResetText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  modalApplyBtn: {
    flex: 2,
    backgroundColor: '#0052CC',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  modalApplyText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  chip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
  },
  chipActive: {
    backgroundColor: '#0052CC',
    borderColor: '#0052CC',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  sectionCount: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  trxCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  trxTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  trxIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#EBF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trxCode: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  trxDate: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  successBadge: {
    borderWidth: 1,
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  successText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  pendingBadge: {
    borderColor: '#FCD34D',
    backgroundColor: '#FFFBEB',
  },
  trxBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 12,
  },
  trxLabel: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 3,
  },
  trxItems: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  trxItemsDetail: {
    fontSize: 12,
    fontWeight: '400',
    color: '#64748B',
  },
  totalBox: {
    alignItems: 'flex-end',
  },
  trxTotal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0052CC',
  },
  notePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    backgroundColor: '#EEF2F7',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    marginTop: 8,
  },
  noteText: {
    fontSize: 11,
    color: '#475569',
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 30,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 12,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 20,
  },
  resetButton: {
    flexDirection: 'row',
    backgroundColor: '#0052CC',
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  resetButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});