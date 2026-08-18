import React, { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

interface DriverTrackingState {
  isTracking: boolean;
  setIsTracking: (value: boolean) => void;
}

const DriverTrackingContext = createContext<DriverTrackingState>({
  isTracking: false,
  setIsTracking: () => {},
});

export function DriverTrackingProvider({ children }: { children: ReactNode }) {
  const [isTracking, setIsTracking] = useState(false);

  const setTracking = useCallback((value: boolean) => {
    setIsTracking(value);
  }, []);

  return (
    <DriverTrackingContext.Provider value={{ isTracking, setIsTracking: setTracking }}>
      {children}
    </DriverTrackingContext.Provider>
  );
}

export function useDriverTracking() {
  return useContext(DriverTrackingContext);
}
