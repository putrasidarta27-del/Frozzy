import { router } from 'expo-router';
import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';

const BLUE = '#0052CC';
const MUTED = '#64748B';

export default function SignInScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    const emailBersih = email.trim().toLowerCase();
    if (!emailBersih || !password) {
      Alert.alert('Peringatan', 'Email dan Kata Sandi wajib diisi');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(emailBersih)) {
      Alert.alert('Peringatan', 'Format email tidak valid');
      return;
    }

    try {
      setLoading(true);
      await signIn(emailBersih, password, rememberMe);
    } catch (e) {
      Alert.alert('Login Gagal', e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header: logo + judul + subjudul + badge */}
        <View style={styles.headerContainer}>
          <View style={styles.logoBox}>
            <View style={styles.snowflakeInner}>
              <Ionicons name="snow-outline" size={26} color={BLUE} />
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

        {/* Form */}
        <View style={styles.formCard}>
          <Text style={styles.label}>Email</Text>
          <View style={styles.inputContainer}>
            <Ionicons name="mail-outline" size={20} color={MUTED} />
            <TextInput
              style={styles.input}
              placeholder="Masukkan email akun"
              placeholderTextColor="#A0AEC0"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <View style={styles.passwordHeaderRow}>
            <Text style={styles.label}>Kata Sandi</Text>
            <TouchableOpacity onPress={() => router.push('/forgot-password')}>
              <Text style={styles.forgotText}>Lupa Sandi?</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={20} color={MUTED} />
            <TextInput
              style={styles.input}
              placeholder="Masukkan kata sandi"
              placeholderTextColor="#A0AEC0"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              style={styles.eyeButton}
              accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={22}
                color={MUTED}
              />
            </TouchableOpacity>
          </View>

          {/* Ingat Akun Saya (checkbox) & versi */}
          <View style={styles.rowRemember}>
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setRememberMe(!rememberMe)}
              activeOpacity={0.7}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxOn]}>
                {rememberMe && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
              </View>
              <Text style={styles.rememberText}>Ingat Akun Saya</Text>
            </TouchableOpacity>
            <Text style={styles.versionText}>v2.4.1-rc</Text>
          </View>

          {/* Tombol Masuk */}
          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <View style={styles.buttonContent}>
                <Text style={styles.buttonText}>Masuk</Text>
                <Ionicons name="arrow-forward" size={20} color="#FFFFFF" style={{ marginLeft: 8 }} />
              </View>
            )}
          </TouchableOpacity>

          {/* Daftar */}
          <View style={styles.signUpBox}>
            <Text style={styles.signUpHint}>Belum punya akun?</Text>
            <TouchableOpacity onPress={() => router.push('/sign-up')}>
              <Text style={styles.signUpLink}>Daftar Sekarang</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footerInfo}>
          <Ionicons name="shield-checkmark-outline" size={18} color="#047857" />
          <Text style={styles.footerText}>
            Sistem Terhubung ke Database Stok Offline & Server Frozzy
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingVertical: 30,
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoBox: {
    width: 68,
    height: 68,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  snowflakeInner: {
    width: 44,
    height: 44,
    backgroundColor: '#F0F5FF',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: BLUE,
    letterSpacing: 0.2,
  },
  appSubtitle: {
    fontSize: 12,
    color: MUTED,
    marginTop: 4,
    textAlign: 'center',
  },
  badgeContainer: {
    backgroundColor: '#DEEBFF',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
    marginTop: 10,
  },
  badgeText: {
    fontSize: 11,
    color: BLUE,
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    padding: 22,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#EDF2F7',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
    marginTop: 12,
  },
  passwordHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  forgotText: {
    fontSize: 12,
    color: BLUE,
    fontWeight: '600',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    marginLeft: 10,
    paddingVertical: 12,
    fontSize: 14,
    color: '#1E293B',
  },
  eyeButton: {
    paddingVertical: 6,
    paddingLeft: 6,
  },
  rowRemember: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 4,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxOn: {
    backgroundColor: BLUE,
    borderColor: BLUE,
  },
  rememberText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#334155',
  },
  versionText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  button: {
    backgroundColor: BLUE,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  buttonDisabled: {
    backgroundColor: '#93C5FD',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  signUpBox: {
    alignItems: 'center',
    marginTop: 18,
  },
  signUpHint: {
    fontSize: 12,
    color: MUTED,
  },
  signUpLink: {
    fontSize: 13,
    color: BLUE,
    fontWeight: '700',
    marginTop: 4,
  },
  footerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    paddingHorizontal: 16,
    gap: 6,
  },
  footerText: {
    flexShrink: 1,
    textAlign: 'center',
    color: MUTED,
    fontSize: 11,
    fontWeight: '500',
  },
});