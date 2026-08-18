import React from 'react';
import DriverDashboardPanel from '../features/driver/components/DriverDashboardPanel';
import { DriverTrackingProvider } from '../features/driver/context/DriverTrackingContext';

interface DriverScreenProps {
  onExitDriverMode?: () => void;
  /** Abre el menú lateral (hamburguesa) */
  onOpenMenu?: () => void;
}

/**
 * Pantalla de conductor — pantalla única enfocada en iniciar/detener el
 * servicio de ubicación. El proveedor de tracking envuelve el panel para
 * conservar el estado del servicio de forma centralizada.
 */
export default function DriverScreen({ onExitDriverMode, onOpenMenu }: DriverScreenProps) {
  return (
    <DriverTrackingProvider>
      <DriverDashboardPanel onExitDriverMode={onExitDriverMode} onOpenMenu={onOpenMenu} />
    </DriverTrackingProvider>
  );
}
