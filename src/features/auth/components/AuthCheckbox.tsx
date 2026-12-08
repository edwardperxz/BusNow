import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';

interface AuthCheckboxProps {
  colors: ReturnType<typeof getTheme>;
  checked: boolean;
  onToggle: () => void;
  /** Abre la pantalla de términos. */
  onPressTerms: () => void;
  /** Abre la pantalla de política de privacidad. */
  onPressPrivacy: () => void;
  /** Mensaje de error si no se aceptó. */
  error?: string | null;
}

/**
 * Checkbox de aceptación de términos y política de privacidad, con enlaces
 * pulsables a cada documento.
 */
export default function AuthCheckbox({
  colors,
  checked,
  onToggle,
  onPressTerms,
  onPressPrivacy,
  error,
}: AuthCheckboxProps) {
  const { t } = useSettings();
  const linkStyle = [styles.link, { color: colors.primaryText }];

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={onToggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={[
            styles.box,
            {
              backgroundColor: checked ? colors.primary : 'transparent',
              borderColor: error ? colors.error : checked ? colors.primary : colors.gray400,
            },
          ]}
        >
          {checked ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
        </TouchableOpacity>

        <Text style={[styles.text, { color: colors.gray700 }]}>
          {t('auth.acceptTermsPrefix')}
          <Text style={linkStyle} onPress={onPressTerms}>
            {t('auth.acceptTermsLink')}
          </Text>
          {t('auth.acceptTermsMiddle')}
          <Text style={linkStyle} onPress={onPressPrivacy}>
            {t('auth.acceptPrivacyLink')}
          </Text>
        </Text>
      </View>

      {error ? <Text style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 16,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 1,
  },
  text: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  link: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  error: {
    fontSize: 12,
    marginTop: 6,
    marginLeft: 32,
  },
});
