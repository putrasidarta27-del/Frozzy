import { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ambilNamaPembeli, kirimStrukWhatsApp } from '../utils/struk';

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

function KontenModalWhatsApp({ trx, onClose }) {
  const [nomorHp, setNomorHp] = useState('');
  const [error, setError] = useState('');
  const [mengirim, setMengirim] = useState(false);

  const namaPembeli = ambilNamaPembeli(trx);
  const punyaNamaPelanggan = Boolean(
    String(trx?.namaPembeli ?? trx?.nama_pembeli ?? trx?.pelanggan?.nama ?? trx?.namaPelanggan ?? '').trim()
  );

  const handleKirim = async () => {
    if (mengirim) return;
    setError('');
    setMengirim(true);
    try {
      const hasil = await kirimStrukWhatsApp(trx, nomorHp);
      if (!hasil.ok) {
        setError(hasil.pesan || 'Gagal mengirim struk ke WhatsApp.');
        return;
      }
      onClose?.();
    } finally {
      setMengirim(false);
    }
  };

  return (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.waBadge}>
            <MaterialCommunityIcons name="whatsapp" size={20} color="#FFFFFF" />
          </View>
          <Text style={styles.title}>Kirim Struk via WhatsApp</Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <MaterialCommunityIcons name="close" size={22} color="#475569" />
        </TouchableOpacity>
      </View>

      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>No. Transaksi</Text>
          <Text style={styles.infoValue}>{trx.id || '-'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Nama Pembeli</Text>
          <Text style={styles.infoValue}>
            {namaPembeli}
            {!punyaNamaPelanggan ? ' (default)' : ''}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Total Pembayaran</Text>
          <Text style={[styles.infoValue, { color: '#0052CC' }]}>{rupiah(trx.total)}</Text>
        </View>
      </View>

      <Text style={styles.inputLabel}>Nomor WhatsApp Pembeli</Text>
      <View style={[styles.inputBox, !!error && styles.inputBoxError]}>
        <MaterialCommunityIcons name="phone-outline" size={18} color="#64748B" />
        <TextInput
          style={styles.input}
          placeholder="Contoh: 081234567890 atau 62812..."
          placeholderTextColor="#94A3B8"
          keyboardType="phone-pad"
          value={nomorHp}
          onChangeText={(v) => {
            setNomorHp(v);
            if (error) setError('');
          }}
          editable={!mengirim}
        />
        {nomorHp.length > 0 && !mengirim && (
          <TouchableOpacity onPress={() => setNomorHp('')}>
            <MaterialCommunityIcons name="close-circle" size={18} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>
      {!!error && <Text style={styles.errorText}>{error}</Text>}
      <Text style={styles.hint}>
        Nama pembeli diambil otomatis dari data transaksi yang dipilih.
      </Text>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={mengirim}>
          <Text style={styles.cancelText}>Batal</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sendBtn, mengirim && { opacity: 0.6 }]}
          onPress={handleKirim}
          disabled={mengirim}
          activeOpacity={0.85}
        >
          {mengirim ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <MaterialCommunityIcons name="whatsapp" size={19} color="#FFFFFF" />
              <Text style={styles.sendText}>Buka WhatsApp</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function ModalWhatsAppStruk({ visible, trx, onClose }) {
  if (!trx) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {visible && <KontenModalWhatsApp key={trx.id || 'trx'} trx={trx} onClose={onClose} />}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 30,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  waBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  infoCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
    marginBottom: 14,
  },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  infoLabel: { fontSize: 12, color: '#64748B' },
  infoValue: { fontSize: 12, fontWeight: '700', color: '#0F172A', flexShrink: 1, textAlign: 'right' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#FFFFFF',
  },
  inputBoxError: { borderColor: '#DC2626' },
  input: { flex: 1, fontSize: 14, color: '#0F172A' },
  errorText: { fontSize: 12, color: '#DC2626', marginTop: 6 },
  hint: { fontSize: 11, color: '#64748B', marginTop: 8, lineHeight: 16 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelText: { fontSize: 14, fontWeight: '700', color: '#475569' },
  sendBtn: {
    flex: 2,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#16A34A',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  sendText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
