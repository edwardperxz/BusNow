import { showAlert } from '../services/appAlert';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth, PublicUserRole } from '../context/AuthContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { AuthNavigation } from '../features/auth/types';
import { getAuthErrorMessage } from '../features/auth/utils/authErrors';
import { getPasswordStrength, isValidEmail, MIN_PASSWORD_LENGTH } from '../features/auth/utils/validation';
import AuthScreenLayout from '../features/auth/components/AuthScreenLayout';
import AuthField from '../features/auth/components/AuthField';
import AuthPrimaryButton from '../features/auth/components/AuthPrimaryButton';
import AuthSecondaryButton from '../features/auth/components/AuthSecondaryButton';
import AuthErrorBanner from '../features/auth/components/AuthErrorBanner';
import AuthCheckbox from '../features/auth/components/AuthCheckbox';
import PasswordStrengthBar from '../features/auth/components/PasswordStrengthBar';
import RoleSelector from '../features/auth/components/RoleSelector';

interface RegisterScreenProps {
  navigation: AuthNavigation;
}

export default function RegisterScreen({ navigation }: RegisterScreenProps) {
  const { signUp, continueAsGuest } = useAuth();
  const { colors } = useAppTheme();
  const { t } = useSettings();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<PublicUserRole>('passenger');
  const [busNumber, setBusNumber] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);

  const [banner, setBanner] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);

  // Validaciones en tiempo real
  const emailError = email.length > 0 && !isValidEmail(email) ? t('auth.invalidEmailInline') : null;
  const strength = useMemo(() => getPasswordStrength(password), [password]);
  const confirmError =
    confirmPassword.length > 0 && confirmPassword !== password ? t('auth.passwordsDoNotMatch') : null;
  const confirmHint =
    confirmPassword.length > 0 && confirmPassword === password ? t('auth.passwordsMatch') : null;

  const handleRegister = async () => {
    setBanner(null);
    setTermsError(null);

    if (!email || !password || !name) {
      setBanner(t('auth.fillRequiredFields'));
      return;
    }

    if (!isValidEmail(email)) {
      setBanner(t('auth.invalidEmailInline'));
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setBanner(t('auth.passwordMinLength'));
      return;
    }

    if (password !== confirmPassword) {
      setBanner(t('auth.passwordMismatch'));
      return;
    }

    if (role === 'driver' && !busNumber) {
      setBanner(t('auth.busNumberRequired'));
      return;
    }

    if (!acceptedTerms) {
      setTermsError(t('auth.mustAcceptTerms'));
      return;
    }

    setLoading(true);
    try {
      await signUp(email.trim(), password, role, name.trim(), role === 'driver' ? busNumber : undefined);
      showAlert(t('auth.success'), t('auth.accountCreated'));
    } catch (error) {
      setBanner(getAuthErrorMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    try {
      await continueAsGuest();
      navigation.navigate('map');
    } catch {
      setBanner(t('auth.errors.generic'));
    }
  };

  return (
    <AuthScreenLayout
      colors={colors}
      title={t('auth.registerTitle')}
      subtitle={t('auth.registerSubtitle')}
      scrollable
      onBack={navigation.goBack}
      backLabel={t('common.back')}
    >
      <AuthErrorBanner colors={colors} message={banner} />

      <RoleSelector colors={colors} role={role} onChangeRole={setRole} />

      <AuthField
        colors={colors}
        label={t('auth.fullNamePlaceholder')}
        placeholder={t('auth.fullNamePlaceholder')}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
      />

      <AuthField
        colors={colors}
        label={t('auth.emailPlaceholder')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        error={emailError}
      />

      {role === 'driver' && (
        <AuthField
          colors={colors}
          label={t('auth.busNumberPlaceholder')}
          placeholder={t('auth.busNumberPlaceholder')}
          value={busNumber}
          onChangeText={setBusNumber}
        />
      )}

      <AuthField
        colors={colors}
        label={t('auth.passwordPlaceholder')}
        placeholder={t('auth.passwordPlaceholder')}
        value={password}
        onChangeText={setPassword}
        isPassword
      />
      {password.length > 0 ? <PasswordStrengthBar colors={colors} strength={strength} /> : null}

      <AuthField
        colors={colors}
        label={t('auth.confirmPasswordPlaceholder')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        isPassword
        error={confirmError}
        hint={confirmHint}
      />

      <AuthCheckbox
        colors={colors}
        checked={acceptedTerms}
        onToggle={() => {
          setAcceptedTerms((prev) => !prev);
          if (termsError) setTermsError(null);
        }}
        onPressTerms={() => navigation.navigate('terms')}
        onPressPrivacy={() => navigation.navigate('privacy')}
        error={termsError}
      />

      <AuthPrimaryButton colors={colors} label={t('auth.registerButton')} loading={loading} onPress={handleRegister} />

      <View style={styles.spacer} />
      <AuthSecondaryButton colors={colors} label={t('auth.continueWithoutAccount')} onPress={handleGuest} />

      <Text style={[styles.optionalHint, { color: colors.gray500 }]}>{t('auth.registerOptionalHint')}</Text>

      <TouchableOpacity style={styles.linkButton} onPress={() => navigation.navigate('Login')}>
        <Text style={[styles.linkText, { color: colors.primary }]}>{t('auth.hasAccount')}</Text>
      </TouchableOpacity>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  spacer: {
    height: 12,
  },
  optionalHint: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
  linkButton: {
    marginTop: 20,
    alignItems: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
