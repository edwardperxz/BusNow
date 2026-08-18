import { useState, useCallback, useMemo } from 'react';

/**
 * Tipos de modal que pueden ocultar overlays del mapa.
 */
export type ModalType =
  | 'search'          // OpenSourcePlacesSearch desplegado
  | 'routePicker'     // Selector de rutas
  | 'layers'          // Selector de capas de mapa
  | 'noRoute'         // Modal de "no se encontró ruta"
  | 'coordinatePicker' // Modal de selección de coordenadas (admin)
  | 'details'         // Modal de detalles (stop info, bus info)
  | 'popup';          // Popup genérico

/**
 * Hook para gestionar la visibilidad de overlays del mapa.
 *
 * Uso:
 * - Cada pantalla con mapa crea su propia instancia vía `useMapOverlayState()`.
 * - Los modales/popups llaman a `openModal(tipo)` y `closeModal(tipo)`.
 * - Los componentes flotantes leen `areOverlaysVisible` para saber si renderizarse.
 * - Soporta múltiples modales simultáneos — los overlays solo se muestran cuando
 *   TODOS los modales están cerrados.
 */
export interface MapOverlayState {
  /** Al menos un modal está abierto sobre el mapa. */
  isModalOpen: boolean;
  /** Los overlays flotantes deben mostrarse (ningún modal abierto). */
  areOverlaysVisible: boolean;
  /** Registra qué tipo de modales están abiertos actualmente. */
  openModals: ReadonlySet<ModalType>;
  /** Abre un tipo de modal. */
  openModal: (type: ModalType) => void;
  /** Cierra un tipo de modal. */
  closeModal: (type: ModalType) => void;
  /** Legacy: abre/cierra el estado genérico de modal. */
  setModalOpen: (open: boolean) => void;
}

/**
 * Hook para gestionar la visibilidad de overlays del mapa con soporte multi-modal.
 */
export function useMapOverlayState(): MapOverlayState {
  const [openModals, setOpenModals] = useState<Set<ModalType>>(new Set());

  const openModal = useCallback((type: ModalType) => {
    setOpenModals((prev) => {
      if (prev.has(type)) return prev;
      const next = new Set(prev);
      next.add(type);
      return next;
    });
  }, []);

  const closeModal = useCallback((type: ModalType) => {
    setOpenModals((prev) => {
      if (!prev.has(type)) return prev;
      const next = new Set(prev);
      next.delete(type);
      return next;
    });
  }, []);

  const setModalOpen = useCallback((open: boolean) => {
    setOpenModals(open ? new Set(['popup' as ModalType]) : new Set());
  }, []);

  const isModalOpen = openModals.size > 0;
  const areOverlaysVisible = !isModalOpen;

  return useMemo(
    () => ({
      isModalOpen,
      areOverlaysVisible,
      openModals,
      openModal,
      closeModal,
      setModalOpen,
    }),
    [isModalOpen, areOverlaysVisible, openModals, openModal, closeModal, setModalOpen],
  );
}
