import React from 'react';
import Button from '../../../components/ui/Button';

interface AuthPrimaryButtonProps {
  label: string;
  loading?: boolean;
  onPress: () => void;
}

export default function AuthPrimaryButton({ label, loading = false, onPress }: AuthPrimaryButtonProps) {
  return <Button label={label} loading={loading} onPress={onPress} />;
}
