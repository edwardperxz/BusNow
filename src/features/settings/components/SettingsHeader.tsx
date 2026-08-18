import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';

interface SettingsHeaderProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  onBack: () => void;
}

export default function SettingsHeader({ colors, title, onBack }: SettingsHeaderProps) {
  const insets = useSafeAreaInsets();
  const iconColor = colors.white === '#1F1F1F' ? '#FFFFFF' : colors.white;

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.primary,
          paddingTop: insets.top + CommonStyles.spacing.md,
        },
      ]}
    >
      <View style={styles.row}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={22} color={iconColor} />
        </TouchableOpacity>

        <Text style={[styles.title, { color: iconColor }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingBottom: CommonStyles.spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
    marginRight: 40,
  },
});
