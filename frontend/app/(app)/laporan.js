// app/(app)/laporan.js
// [DITAMBAHKAN - FND-003] Halaman Laporan Penjualan (khusus Pemilik).
// Menampilkan agregasi dari backend: omzet, jumlah transaksi, jumlah produk,
// produk terlaris, dan ringkasan per hari untuk laporan mingguan.
/* global URL, document */
import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, TextInput, Alert, Platform,
} from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { ambilLaporanHarian, ambilLaporanMingguan, ambilLaporanRentang, urlLaporanExcel } from '../../services/laporanService';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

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

function tanggalWibIso(selisihHari = 0) {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000 - selisihHari * 24 * 60 * 60 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}
function tanggalValid(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim())) return false;
  const d = new Date(`${s.trim()}T00:00:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s.trim();
}

export default function LaporanScreen() {
  const { token, user } = useAuth();
  const [tab, setTab] = useState('harian'); // harian | mingguan | rentang
  const [dari, setDari] = useState(() => tanggalWibIso(6));
  const [sampai, setSampai] = useState(() => tanggalWibIso(0));
  const [rentangAktif, setRentangAktif] = useState(() => ({
    dari: tanggalWibIso(6),
    sampai: tanggalWibIso(0),
  }));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [memuatUlang, setMemuatUlang] = useState(false);
  const [mengunduh, setMengunduh] = useState(false);

  const boleh = user?.role === 'Pemilik';

  const muat = useCallback(async () => {
    if (!token) return;
    try {
      let hasil;
      if (tab === 'harian') {
        hasil = await ambilLaporanHarian(token);
      } else if (tab === 'mingguan') {
        hasil = await ambilLaporanMingguan(token);
      } else {
        hasil = await ambilLaporanRentang(token, rentangAktif.dari, rentangAktif.sampai);
      }
      setData(hasil);
    } catch (e) {
      console.log('Gagal memuat laporan:', e.message);
    } finally {
      setLoading(false);
      setMemuatUlang(false);
    }
  }, [token, tab, rentangAktif]);

  const terapkanRentang = () => {
    const d1 = dari.trim();
    const d2 = sampai.trim();
    if (!tanggalValid(d1) || !tanggalValid(d2)) {
      Alert.alert('Format Tanggal Salah', 'Gunakan format YYYY-MM-DD (contoh: 2026-12-09).');
      return;
    }
    if (d1 > d2) {
      Alert.alert('Rentang Tidak Valid', 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
      return;
    }
    setLoading(true);
    setRentangAktif({ dari: d1, sampai: d2 });
  };

  const downloadExcel = async () => {
    if (!data) return;
    if (!Array.isArray(data.transaksi) || data.transaksi.length === 0) {
      Alert.alert('Tidak Ada Data', 'Laporan tidak memiliki data untuk diunduh.');
      return;
    }
    if (mengunduh) return;
    setMengunduh(true);

    const jenisNama = tab === 'rentang' ? 'Rentang' : tab === 'mingguan' ? 'Mingguan' : 'Harian';
    const tanggal = tab === 'harian'
      ? data.tanggal
      : tab === 'mingguan'
      ? data.sampai
      : undefined;
    const namaTanggal = tab === 'rentang'
      ? `${data.dari}_${data.sampai}`
      : tanggal || data.sampai || tanggalWibIso(0);
    const filename = `Laporan_Penjualan_${jenisNama}_${namaTanggal}.xlsx`;
    const url = urlLaporanExcel(
      tab,
      tab === 'rentang' ? rentangAktif.dari : undefined,
      tab === 'rentang' ? rentangAktif.sampai : undefined,
      tab !== 'rentang' ? tanggal : undefined
    );

    try {
      if (Platform.OS === 'web') {
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) {
          let pesan = 'Gagal mengunduh laporan Excel.';
          try {
            const hasil = await response.json();
            pesan = hasil?.pesan || pesan;
          } catch {}
          Alert.alert('Unduhan Gagal', pesan);
          return;
        }
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
      } else {
        if (!FileSystem.cacheDirectory) {
          throw new Error('Folder unduhan sementara tidak tersedia.');
        }
        const target = `${FileSystem.cacheDirectory}${filename}`;
        const hasil = await FileSystem.downloadAsync(url, target, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(hasil.uri, {
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            UTI: 'org.openxmlformats.spreadsheetml.sheet',
          });
        } else {
          Alert.alert('Unduhan Selesai', `File Excel tersedia: ${hasil.uri}`);
        }
      }
    } catch (e) {
      Alert.alert('Unduhan Gagal', e?.message || 'File Excel gagal dibuat.');
    } finally {
      setMengunduh(false);
    }
  };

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
              : tab === 'mingguan'
              ? (data ? `${labelTanggal(data.dari)} – ${labelTanggal(data.sampai)}` : '7 hari terakhir')
              : (data ? `${labelTanggal(data.dari)} – ${labelTanggal(data.sampai)}` : 'Rentang khusus')}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.downloadBtn, (loading || mengunduh) && { opacity: 0.6 }]}
          onPress={downloadExcel}
          disabled={loading || mengunduh || !data}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Download laporan dalam format Excel"
        >
          {mengunduh ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <MaterialCommunityIcons name="file-excel-outline" size={17} color="#FFFFFF" />
          )}
          <Text style={styles.downloadBtnText}>Excel</Text>
        </TouchableOpacity>
      </View>

      {/* Tab */}
      <View style={styles.tabRow}>
        <TouchableOpacity style={[styles.tab, tab === 'harian' && styles.tabActive]} onPress={() => { setLoading(true); setTab('harian'); }}>
          <Text style={[styles.tabText, tab === 'harian' && styles.tabTextActive]}>Harian</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'mingguan' && styles.tabActive]} onPress={() => { setLoading(true); setTab('mingguan'); }}>
          <Text style={[styles.tabText, tab === 'mingguan' && styles.tabTextActive]}>Mingguan</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'rentang' && styles.tabActive]} onPress={() => { setLoading(true); setTab('rentang'); }}>
          <Text style={[styles.tabText, tab === 'rentang' && styles.tabTextActive]}>Rentang</Text>
        </TouchableOpacity>
      </View>

      {tab === 'rentang' && (
        <View style={styles.rangeBar}>
          <View style={styles.rangeInputs}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rangeLabel}>Tanggal Mulai</Text>
              <TextInput
                style={styles.rangeInput}
                value={dari}
                onChangeText={setDari}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#94A3B8"
                maxLength={10}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rangeLabel}>Tanggal Akhir</Text>
              <TextInput
                style={styles.rangeInput}
                value={sampai}
                onChangeText={setSampai}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#94A3B8"
                maxLength={10}
              />
            </View>
          </View>
          <TouchableOpacity style={styles.rangeBtn} onPress={terapkanRentang} activeOpacity={0.85}>
            <Text style={styles.rangeBtnText}>Terapkan</Text>
          </TouchableOpacity>
        </View>
      )}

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
  downloadBtn: {
    minWidth: 78,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#15803D',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  downloadBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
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
  rangeBar: {
    backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 10,
  },
  rangeInputs: { flexDirection: 'row', gap: 10 },
  rangeLabel: { fontSize: 11, fontWeight: '600', color: '#64748B', marginBottom: 4 },
  rangeInput: {
    height: 40, borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC', paddingHorizontal: 10, fontSize: 13, color: '#0F172A',
  },
  rangeBtn: {
    height: 40, borderRadius: 10, backgroundColor: '#0052CC',
    justifyContent: 'center', alignItems: 'center',
  },
  rangeBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
