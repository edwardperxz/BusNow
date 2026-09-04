import { showAlert } from '../services/appAlert';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { AuthNavigation } from '../features/auth/types';
import { getAuthErrorMessage } from '../features/auth/utils/authErrors';
import { isValidEmail } from '../features/auth/utils/validation';
import AuthScreenLayout from '../features/auth/components/AuthScreenLayout';
import AuthField from '../features/auth/components/AuthField';
import AuthPrimaryButton from '../features/auth/components/AuthPrimaryButton';
import AuthSecondaryButton from '../features/auth/components/AuthSecondaryButton';
import AuthErrorBanner from '../features/auth/components/AuthErrorBanner';

interface LoginScreenProps {
  navigation: AuthNavigation;
}

export default function LoginScreen({ navigation }: LoginScreenProps) {
  const { signIn, continueAsGuest, resetPassword } = useAuth();
  const { colors } = useAppTheme();
  const { t } = useSettings();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleLogin = async () => {
    setBanner(null);
    setEmailError(null);

    if (!email || !password) {
      setBanner(t('auth.fillAllFields'));
      return;
    }

    if (!isValidEmail(email)) {
      setEmailError(t('auth.invalidEmailInline'));
      return;
    }

    setLoading(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      setBanner(getAuthErrorMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setBanner(null);
    if (!isValidEmail(email)) {
      setEmailError(t('auth.resetEmailNeedEmail'));
      return;
    }

    try {
      await resetPassword(email.trim());
      showAlert(t('auth.resetEmailSentTitle'), t('auth.resetEmailSent'));
    } catch (error) {
      setBanner(getAuthErrorMessage(error, t));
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
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      scrollable
      onBack={navigation.goBack}
      backLabel={t('common.back')}
    >
      <AuthErrorBanner colors={colors} message={banner} />

      <AuthField
        colors={colors}
        label={t('auth.emailPlaceholder')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (emailError) setEmailError(null);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        error={emailError}
      />

      <AuthField
        colors={colors}
        label={t('auth.passwordPlaceholder')}
        placeholder={t('auth.passwordPlaceholder')}
        value={password}
        onChangeText={setPassword}
        isPassword
        autoComplete="password"
      />

      <TouchableOpacity style={styles.forgotButton} onPress={handleForgotPassword}>
        <Text style={[styles.forgotText, { color: colors.secondary }]}>{t('auth.forgotPassword')}</Text>
      </TouchableOpacity>

      <AuthPrimaryButton colors={colors} label={t('auth.loginButton')} loading={loading} onPress={handleLogin} />

      <View style={styles.spacer} />
      <AuthSecondaryButton colors={colors} label={t('auth.continueWithoutAccount')} onPress={handleGuest} />

      <Text style={[styles.optionalHint, { color: colors.gray500 }]}>{t('auth.loginOptionalHint')}</Text>

      <TouchableOpacity style={styles.linkButton} onPress={() => navigation.navigate('Register')}>
        <Text style={[styles.linkText, { color: colors.primary }]}>{t('auth.noAccount')}</Text>
      </TouchableOpacity>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  forgotButton: {
    alignSelf: 'flex-end',
    marginTop: -2,
    marginBottom: 16,
    paddingVertical: 4,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
  },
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
