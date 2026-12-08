import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';

interface ScreenShellProps {
  children: React.ReactNode;
  backgroundColor: string;
  contentStyle?: ViewStyle;
  /** Bordes seguros que aplica el contenedor. Con `AppHeader`, solo `bottom`. */
  edges?: Edge[];
}

/** Contenedor de pantalla a todo el ancho; cada pantalla decide el ancho de su columna. */
export default function ScreenShell({ children, backgroundColor, contentStyle, edges }: ScreenShellProps) {
  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]} edges={edges}>
      <View style={[styles.content, contentStyle]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  content: { flex: 1 },
});
