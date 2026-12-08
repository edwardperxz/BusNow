import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';

interface TipsCardProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  description: string;
}

export default function TipsCard({ colors, title, description }: TipsCardProps) {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: 20,
        padding: CommonStyles.spacing.lg,
        alignItems: 'center',
        marginBottom: CommonStyles.spacing.lg,
        borderWidth: 1,
        borderColor: `${colors.accent}18`,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
      }}
    >
      <View
        style={{
          backgroundColor: `${colors.accent}20`,
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: CommonStyles.spacing.md,
        }}
      >
        <Ionicons name="bulb-outline" size={26} color={colors.accentText} />
      </View>

      <Text
        style={{
          ...CommonStyles.typography.bodyMedium,
          color: colors.gray800,
          marginBottom: CommonStyles.spacing.sm,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          ...CommonStyles.typography.caption,
          color: colors.gray600,
          textAlign: 'center',
          lineHeight: 20,
        }}
      >
        {description}
      </Text>
    </View>
  );
}
