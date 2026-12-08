import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { HomeAction } from '../types';
import { Ionicons } from '@expo/vector-icons';

interface QuickActionsProps {
  actions: HomeAction[];
  colors: ReturnType<typeof getTheme>;
  sectionTitle: string;
}

export default function QuickActions({ actions, colors, sectionTitle }: QuickActionsProps) {
  return (
    <View style={{ marginBottom: CommonStyles.spacing.xl }}>
      <Text
        style={{
          ...CommonStyles.typography.h3,
          marginBottom: CommonStyles.spacing.md,
          color: colors.gray700,
          paddingLeft: CommonStyles.spacing.xs,
        }}
      >
        {sectionTitle}
      </Text>

      {actions.map((action) => (
        <TouchableOpacity
          key={action.id}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 18,
            padding: 16,
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: CommonStyles.spacing.md,
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.06,
            shadowRadius: 8,
            elevation: 2,
          }}
          activeOpacity={0.9}
          onPress={action.onPress}
        >
          <View
            style={{
              width: 56,
              height: 56,
              backgroundColor: action.color,
              borderRadius: CommonStyles.borderRadius.medium,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: CommonStyles.spacing.md,
            }}
          >
            <Ionicons name={action.icon as keyof typeof Ionicons.glyphMap} size={26} color={colors.onPrimary} />
          </View>

          <View style={{ flex: 1 }}>
            <Text
              style={{
                ...CommonStyles.typography.bodyMedium,
                color: colors.gray800,
                marginBottom: 2,
              }}
            >
              {action.title}
            </Text>
            <Text
              style={{
                ...CommonStyles.typography.caption,
                color: colors.gray500,
              }}
            >
              {action.subtitle}
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={20} color={colors.primaryText} />
        </TouchableOpacity>
      ))}
    </View>
  );
}
