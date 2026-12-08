import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';

interface AuthFieldProps extends TextInputProps {
  colors: ReturnType<typeof getTheme>;
  label?: string;
  /** Mensaje de error en línea (rojo). Si existe, resalta el borde. */
  error?: string | null;
  /** Mensaje de éxito/ayuda (verde). Se muestra cuando no hay error. */
  hint?: string | null;
  /** Si es contraseña, muestra el botón de ojo para alternar visibilidad. */
  isPassword?: boolean;
}

/**
 * Campo de formulario reutilizable: etiqueta + input + error/ayuda en línea,
 * con botón de mostrar/ocultar para contraseñas.
 */
export default function AuthField({
  colors,
  label,
  error,
  hint,
  isPassword = false,
  style,
  ...props
}: AuthFieldProps) {
  const { t } = useSettings();
  const [secure, setSecure] = useState(isPassword);
  const [focused, setFocused] = useState(false);

  const borderColor = error ? colors.error : focused ? colors.primaryText : colors.border;

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={[styles.label, { color: colors.gray700 }]}>{label}</Text> : null}

      <View style={styles.inputRow}>
        <TextInput
          {...props}
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          secureTextEntry={isPassword ? secure : props.secureTextEntry}
          style={[
            styles.input,
            {
              backgroundColor: colors.background,
              borderColor,
              color: colors.gray900,
              paddingRight: isPassword ? 48 : 16,
            },
            style,
          ]}
          placeholderTextColor={colors.gray500}
        />

        {isPassword ? (
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setSecure((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={secure ? t('auth.showPassword') : t('auth.hidePassword')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={secure ? 'eye-outline' : 'eye-off-outline'}
              size={22}
              color={colors.gray500}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? (
        <Text style={[styles.message, { color: colors.error }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.message, { color: colors.primaryText }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    position: 'relative',
    justifyContent: 'center',
  },
  input: {
    height: 54,
    fontSize: 16,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderRadius: 14,
  },
  eyeButton: {
    position: 'absolute',
    right: 12,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    fontSize: 12,
    marginTop: 6,
    marginLeft: 4,
  },
});
