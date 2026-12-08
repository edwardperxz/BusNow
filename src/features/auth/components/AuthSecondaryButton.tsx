import React from 'react';
import Button from '../../../components/ui/Button';

/** Botón secundario con contorno, para acciones opcionales (ej. continuar sin cuenta). */
export default function AuthSecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Button label={label} variant="secondary" onPress={onPress} />;
}
