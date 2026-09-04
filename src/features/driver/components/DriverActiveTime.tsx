import React, { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

interface DriverActiveTimeProps {
  /** Momento en que arrancó el servicio. `null` mientras no hay servicio activo. */
  startedAt: Date | null;
  style?: StyleProp<TextStyle>;
  /** Texto que precede al contador, p. ej. "Tiempo activo". */
  label: string;
}

/**
 * Contador del tiempo de servicio, aislado a propósito en su propio componente.
 *
 * El tick de un segundo vivía en `DriverDashboardPanel`, así que cada segundo se volvía a renderizar
 * un componente de casi 800 líneas — durante horas, con la pantalla encendida y el móvil en el
 * soporte del vehículo. Aquí el re-render se limita a esta línea de texto.
 */
export default function DriverActiveTime({ startedAt, style, label }: DriverActiveTimeProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const diff = startedAt ? Math.max(0, Date.now() - startedAt.getTime()) : 0;
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);

  return (
    <Text style={style}>
      {label}: {hours}h {minutes}m {seconds}s
    </Text>
  );
}
