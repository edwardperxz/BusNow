/**
 * Aplica una opacidad a un color de tramo. Sirve para atenuar los tramos NO seleccionados sin
 * duplicar la paleta: acepta hex (`#RRGGBB`) y `rgb()/rgba()`, y devuelve el color intacto en
 * cualquier otro formato antes que producir un color inválido.
 */
export function withAlpha(color: string, opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));

  if (/^#[0-9a-fA-F]{6}$/.test(color)) {
    const alphaHex = Math.round(clamped * 255)
      .toString(16)
      .padStart(2, '0');
    return `${color}${alphaHex}`;
  }

  const rgbMatch = /^rgba?\(([^)]+)\)$/.exec(color);
  if (rgbMatch) {
    const [r, g, b] = rgbMatch[1].split(',').map((part) => part.trim());
    if (r !== undefined && g !== undefined && b !== undefined) {
      return `rgba(${r}, ${g}, ${b}, ${clamped})`;
    }
  }

  return color;
}
