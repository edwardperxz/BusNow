import React, { createContext, useCallback, useContext, useState, ReactNode } from 'react';

/**
 * Controla el "chrome" de navegación flotante (p. ej. el botón hamburguesa) desde pantallas
 * anidadas. Una sub-pantalla que trae su propio header con botón de volver (como el detalle de
 * ruta) puede ocultarlo mientras está montada para evitar que se superponga al botón de regreso.
 */
interface NavChromeContextType {
  /** true cuando alguna sub-pantalla pidió ocultar el chrome flotante. */
  chromeHidden: boolean;
  /** Marca/desmarca la ocultación del chrome. */
  setChromeHidden: (hidden: boolean) => void;
  /**
   * true mientras una pantalla no deja salir de ella (el conductor con el servicio activo). En el
   * móvil basta con ocultar el botón de menú; en la web ancha la barra superior está siempre a la
   * vista y tiene que desactivarse.
   */
  navLocked: boolean;
  setNavLocked: (locked: boolean) => void;
}

const NavChromeContext = createContext<NavChromeContextType | undefined>(undefined);

export const NavChromeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [chromeHidden, setChromeHidden] = useState(false);
  const [navLocked, setNavLocked] = useState(false);

  return (
    <NavChromeContext.Provider value={{ chromeHidden, setChromeHidden, navLocked, setNavLocked }}>
      {children}
    </NavChromeContext.Provider>
  );
};

export const useNavChrome = () => {
  const context = useContext(NavChromeContext);
  if (context === undefined) {
    throw new Error('useNavChrome must be used within a NavChromeProvider');
  }
  return context;
};

/**
 * Oculta el chrome flotante mientras el componente que lo usa esté montado y lo restaura al
 * desmontarse. Úsalo en pantallas con header/back propio.
 */
export const useHideNavChrome = (enabled = true) => {
  const { setChromeHidden } = useNavChrome();

  React.useEffect(() => {
    if (!enabled) return undefined;
    setChromeHidden(true);
    return () => setChromeHidden(false);
  }, [enabled, setChromeHidden]);
};

/** Bloquea la navegación de la app mientras `locked` sea true y el componente siga montado. */
export const useLockNav = (locked: boolean) => {
  const { setNavLocked } = useNavChrome();

  React.useEffect(() => {
    if (!locked) return undefined;
    setNavLocked(true);
    return () => setNavLocked(false);
  }, [locked, setNavLocked]);
};
