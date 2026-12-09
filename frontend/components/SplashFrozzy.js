import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

const BLUE = '#0052CC';
const MUTED = '#64748B';

export default function SplashFrozzy({ loading, error, onRetry }) {
  const tampilError = Boolean(error) && !loading;

  return (
    <View style={styles.container}>
      <View style={styles.center}>
        <View style={styles.logoBox}>
          <View style={styles.snowflakeInner}>
            <Ionicons name="snow-outline" size={38} color={BLUE} />
          </View>
        </View>

        <Text style={styles.appTitle}>Frozzy</Text>
        <Text style={styles.appSubtitle}>
          Aplikasi Distribusi & Manajemen Stok Frozen Food
        </Text>

        <View style={styles.badgeContainer}>
          <Text style={styles.badgeText}>Cold Storage Suite</Text>
        </View>
      </View>

      <View style={styles.bottomArea}>
        {tampilError ? (
          <View style={styles.errorCard}>
            <View style={styles.errorIconBox}>
              <MaterialCommunityIcons name="wifi-off" size={24} color="#DC2626" />
            </View>
            <Text style={styles.errorTitle}>Koneksi ke Server Gagal</Text>
            <Text style={styles.errorMessage}>{error}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={onRetry}
              activeOpacity={0.85}
            >
              <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.retryText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={BLUE} />
            <Text style={styles.loadingText}>
              {loading ? 'Memeriksa sesi...' : 'Menyiapkan aplikasi...'}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 56,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoBox: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
    elevation: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  snowflakeInner: {
    width: 62,
    height: 62,
    borderRadius: 18,
    backgroundColor: '#EBF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.4,
  },
  appSubtitle: {
    fontSize: 13,
    color: MUTED,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 20,
    lineHeight: 19,
  },
  badgeContainer: {
    marginTop: 14,
    backgroundColor: '#EBF2FF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: BLUE,
  },
  bottomArea: {
    minHeight: 140,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingWrap: {
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: MUTED,
    fontWeight: '500',
  },
  errorCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
  },
  errorIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  errorMessage: {
    fontSize: 12,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BLUE,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 12,
    width: '100%',
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
