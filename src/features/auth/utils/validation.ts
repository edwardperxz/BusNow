/**
 * Validaciones reutilizables para los formularios de autenticación.
 * Mantienen la lógica fuera de las pantallas para que Login y Register compartan
 * el mismo criterio (correo válido, fuerza de contraseña, etc.).
 */

/** Valida un correo con un patrón simple pero suficiente para la UI. */
export function isValidEmail(email: string): boolean {
  const value = email.trim();
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export type PasswordStrength = 'weak' | 'medium' | 'strong';

/**
 * Calcula la fuerza de una contraseña de forma incremental.
 * - weak: menos de 6 caracteres o muy simple
 * - medium: cumple el mínimo y algún criterio extra
 * - strong: larga y con variedad de caracteres
 */
export function getPasswordStrength(password: string): PasswordStrength {
  if (password.length < 6) return 'weak';

  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score >= 3) return 'strong';
  if (score >= 1) return 'medium';
  return 'weak';
}

/** Longitud mínima aceptada por Firebase Auth. */
export const MIN_PASSWORD_LENGTH = 6;
