import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';

interface HomeHeroProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  subtitle: string;
  statusLabel: string;
}

export default function HomeHero({ colors, title, subtitle, statusLabel }: HomeHeroProps) {
  return (
    <View
      style={{
        backgroundColor: colors.primary,
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.12,
        shadowRadius: 18,
        elevation: 6,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: CommonStyles.spacing.md }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: 'rgba(255,255,255,0.18)',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: CommonStyles.spacing.sm,
          }}
        >
          {/* Icono, no logo: a 48 px el lockup no se lee, y el emoji cambia de forma en cada sistema. */}
          <Ionicons name="bus" size={24} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', opacity: 0.9 }}>
            BusNow
          </Text>
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>{statusLabel}</Text>
        </View>
      </View>

      <Text
        style={{
          ...CommonStyles.typography.h2,
          color: '#FFFFFF',
          marginBottom: CommonStyles.spacing.xs,
          fontWeight: '700',
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          ...CommonStyles.typography.body,
          color: 'rgba(255,255,255,0.86)',
          marginBottom: CommonStyles.spacing.md,
          lineHeight: 20,
        }}
      >
        {subtitle}
      </Text>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: 'rgba(255,255,255,0.14)',
          borderRadius: 999,
          alignSelf: 'flex-start',
          paddingVertical: 8,
          paddingHorizontal: 12,
        }}
      >
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            marginRight: 8,
            backgroundColor: '#6EE7B7',
          }}
        />
        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600' }}>{statusLabel}</Text>
      </View>
    </View>
  );
}
