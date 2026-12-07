// app/(app)/laporan.js
// [DITAMBAHKAN - FND-003] Halaman Laporan Penjualan (khusus Pemilik).
// Menampilkan agregasi dari backend: omzet, jumlah transaksi, jumlah produk,
// produk terlaris, dan ringkasan per hari untuk laporan mingguan.
import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { ambilLaporanHarian, ambilLaporanMingguan } from '../../services/laporanService';

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function labelTanggal(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
function labelHariSingkat(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const hari = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  return hari[new Date(y, m - 1, d).getDay()];
}

export default function LaporanScreen() {
  const { token, user } = useAuth();
  const [tab, setTab] = useState('harian'); // harian | mingguan
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [memuatUlang, setMemuatUlang] = useState(false);

  const boleh = user?.role === 'Pemilik';

  const muat = useCallback(async () => {
    if (!token) return;
    try {
      const hasil = tab === 'harian'
        ? await ambilLaporanHarian(token)
        : await ambilLaporanMingguan(token);
      setData(hasil);
    } catch (e) {
      console.log('Gagal memuat laporan:', e.message);
    } finally {
      setLoading(false);
      setMemuatUlang(false);
    }
  }, [token, tab]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muat();
  }, [muat]);

  if (!boleh) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }]}>
        <MaterialCommunityIcons name="lock-outline" size={48} color="#94A3B8" />
        <Text style={styles.deniedTitle}>Khusus Pemilik</Text>
        <Text style={styles.deniedText}>Hanya Pemilik usaha yang dapat melihat laporan penjualan.</Text>
        <TouchableOpacity style={styles.deniedBtn} onPress={() => router.back()}>
          <Text style={styles.deniedBtnText}>Kembali</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const omzetMaks = data?.ringkasan_harian
    ? Math.max(1, ...data.ringkasan_harian.map((h) => h.omzet))
    : 1;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialCommunityIcons name="arrow-left" size={22} color="#0052CC" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Laporan Penjualan</Text>
          <Text style={styles.headerSub}>
            {tab === 'harian'
              ? (data ? labelTanggal(data.tanggal) : 'Hari ini')
              : (data ? `${labelTanggal(data.dari)} – ${labelTanggal(data.sampai)}` : '7 hari terakhir')}
          </Text>
        </View>
      </View>

      {/* Tab */}
      <View style={styles.tabRow}>
        <TouchableOpacity style={[styles.tab, tab === 'harian' && styles.tabActive]} onPress={() => { setLoading(true); setTab('harian'); }}>
          <Text style={[styles.tabText, tab === 'harian' && styles.tabTextActive]}>Harian</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'mingguan' && styles.tabActive]} onPress={() => { setLoading(true); setTab('mingguan'); }}>
          <Text style={[styles.tabText, tab === 'mingguan' && styles.tabTextActive]}>Mingguan</Text>
        </TouchableOpacity>
      </View>

      {loading || !data ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#0052CC" /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={memuatUlang} onRefresh={() => { setMemuatUlang(true); muat(); }} />}
        >
          {/* Kartu ringkasan */}
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Total Omzet</Text>
            <Text style={styles.summaryOmzet}>{rupiah(data.omzet)}</Text>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <MaterialCommunityIcons name="receipt-text-outline" size={18} color="#FFFFFF" />
                <Text style={styles.summaryItemValue}>{data.jumlah_transaksi}</Text>
                <Text style={styles.summaryItemLabel}>Transaksi</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <MaterialCommunityIcons name="package-variant-closed" size={18} color="#FFFFFF" />
                <Text style={styles.summaryItemValue}>{data.jumlah_produk}</Text>
                <Text style={styles.summaryItemLabel}>Produk Terjual</Text>
              </View>
            </View>
          </View>

          {/* Ringkasan per hari (mingguan) */}
          {tab === 'mingguan' && (
            <>
              <Text style={styles.sectionTitle}>Ringkasan Per Hari</Text>
              <View style={styles.card}>
                {data.ringkasan_harian.map((h, idx) => (
                  <View key={h.tanggal} style={[styles.hariRow, idx > 0 && styles.hariRowBorder]}>
                    <View style={{ width: 44 }}>
                      <Text style={styles.hariLabel}>{labelHariSingkat(h.tanggal)}</Text>
                      <Text style={styles.hariTanggal}>{labelTanggal(h.tanggal).slice(0, 6)}</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${Math.max(4, (h.omzet / omzetMaks) * 100)}%` }]} />
                    </View>
                    <View style={{ alignItems: 'flex-end', minWidth: 90 }}>
                      <Text style={styles.hariOmzet}>{rupiah(h.omzet)}</Text>
                      <Text style={styles.hariTrx}>{h.jumlah_transaksi} trx</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Produk terlaris */}
          <Text style={styles.sectionTitle}>Produk Terlaris</Text>
          <View style={styles.card}>
            {data.produk_terjual.length === 0 ? (
              <Text style={styles.emptyText}>Belum ada penjualan pada periode ini.</Text>
            ) : (
              data.produk_terjual.slice(0, 8).map((p, idx) => (
                <View key={p.id_produk} style={[styles.produkRow, idx > 0 && styles.produkRowBorder]}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.produkNama} numberOfLines={1}>{p.nama_produk}</Text>
                    <Text style={styles.produkQty}>{p.jumlah_terjual} terjual</Text>
                  </View>
                  <Text style={styles.produkTotal}>{rupiah(p.total)}</Text>
                </View>
              ))
            )}
          </View>

          {/* Daftar transaksi */}
          <Text style={styles.sectionTitle}>
            {tab === 'harian' ? 'Transaksi Hari Ini' : 'Transaksi Periode Ini'} ({data.transaksi.length})
          </Text>
          <View style={styles.card}>
            {data.transaksi.length === 0 ? (
              <Text style={styles.emptyText}>Belum ada transaksi berhasil.</Text>
            ) : (
              data.transaksi.map((t, idx) => (
                <View key={t.id_transaksi} style={[styles.trxRow, idx > 0 && styles.trxRowBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.trxKode}>TRX-{String(t.id_transaksi).padStart(3, '0')}</Text>
                    <Text style={styles.trxSub}>
                      {t.metode_transaksi} · {t.kanal} · {t.jumlah_item} item · {t.kasir}
                    </Text>
                  </View>
                  <Text style={styles.trxTotal}>{rupiah(t.total_transaksi)}</Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.notePill}>
            <MaterialCommunityIcons name="information-outline" size={13} color="#475569" />
            <Text style={styles.noteText}>Hanya transaksi Lunas yang dihitung sebagai penjualan.</Text>
          </View>
        </ScrollView>
      )}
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
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: '#F1F5F9' },
  tabActive: { backgroundColor: '#0052CC' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#FFFFFF' },
  scroll: { padding: 16, paddingBottom: 40 },
  summaryCard: {
    backgroundColor: '#0052CC', borderRadius: 18, padding: 20, marginBottom: 16,
  },
  summaryLabel: { fontSize: 12, color: '#DBEAFE', fontWeight: '600' },
  summaryOmzet: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 4, marginBottom: 18 },
  summaryRow: { flexDirection: 'row', alignItems: 'center' },
  summaryItem: { flex: 1, alignItems: 'center', gap: 3 },
  summaryItemValue: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  summaryItemLabel: { fontSize: 11, color: '#DBEAFE' },
  summaryDivider: { width: 1, height: 40, backgroundColor: 'rgba(219,234,254,0.35)' },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: '#334155', marginTop: 8, marginBottom: 10 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 14, paddingHorizontal: 14,
    borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 16,
  },
  hariRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  hariRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  hariLabel: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  hariTanggal: { fontSize: 10, color: '#94A3B8' },
  barTrack: { flex: 1, height: 8, backgroundColor: '#EEF2F7', borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#0052CC', borderRadius: 4 },
  hariOmzet: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  hariTrx: { fontSize: 10, color: '#94A3B8', marginTop: 1 },
  produkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  produkRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  rankBadge: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#EBF2FF',
    justifyContent: 'center', alignItems: 'center',
  },
  rankText: { fontSize: 11, fontWeight: '800', color: '#0052CC' },
  produkNama: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  produkQty: { fontSize: 11, color: '#64748B', marginTop: 1 },
  produkTotal: { fontSize: 13, fontWeight: '700', color: '#0052CC' },
  trxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  trxRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  trxKode: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  trxSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  trxTotal: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  emptyText: { fontSize: 12, color: '#64748B', paddingVertical: 16, textAlign: 'center' },
  notePill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6,
    backgroundColor: '#EEF2F7', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16,
  },
  noteText: { fontSize: 11, color: '#475569' },
  deniedTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginTop: 12 },
  deniedText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  deniedBtn: { backgroundColor: '#0052CC', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28 },
  deniedBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
