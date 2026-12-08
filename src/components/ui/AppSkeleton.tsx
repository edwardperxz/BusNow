import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SkeletonBlock from './SkeletonBlock';
import { SkeletonList } from './Skeletons';
import { useAppTheme } from '../../hooks/useAppTheme';
import { contentWidth, radius, spacing } from '../../styles/tokens';

/** Armazón de la app (cabecera y lista) mientras se resuelve la sesión. */
export default function AppSkeleton() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.header, paddingTop: insets.top + spacing.md }]}>
        <SkeletonBlock width="48%" height={26} color={colors.headerControl} />
      </View>
      <SkeletonList count={5} style={styles.list} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  list: { width: '100%', maxWidth: contentWidth.reading, alignSelf: 'center', padding: spacing.md },
});
