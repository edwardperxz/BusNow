import React from 'react';
import { StyleSheet, TextInput, TextInputProps } from 'react-native';
import { getTheme } from '../../../styles/colors';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';

interface AuthTextInputProps extends TextInputProps {
  colors: ReturnType<typeof getTheme>;
}

export default function AuthTextInput({ colors, style, ...props }: AuthTextInputProps) {
  const { isSmallPhone, isTablet, isDesktop } = useResponsiveLayout();
  const inputHeight = isSmallPhone ? 52 : isTablet || isDesktop ? 60 : 56;
  const inputFontSize = isSmallPhone ? 15 : 16;
  const inputPaddingHorizontal = isSmallPhone ? 14 : 16;

  return (
    <TextInput
      {...props}
      style={[
        styles.input,
        {
          height: inputHeight,
          fontSize: inputFontSize,
          paddingHorizontal: inputPaddingHorizontal,
        },
        {
          backgroundColor: colors.gray100,
          borderColor: colors.gray300,
          color: colors.gray900,
        },
        style,
      ]}
      placeholderTextColor={colors.gray500}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
});
