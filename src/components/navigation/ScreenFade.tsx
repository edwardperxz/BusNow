import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

interface ScreenFadeProps {
  /** Clave de la pantalla activa (p. ej. el valor de `activeScreen`). Al cambiar, se reinicia el fade-in. */
  screenKey: string;
  children: React.ReactNode;
}

/** Duración del fade-in de entrada, en ms. Consistente con el drawer (280ms). */
const FADE_DURATION = 280;
/** Desplazamiento inicial hacia abajo (px) desde el que sube la pantalla entrante. */
const SLIDE_OFFSET = 16;

/**
 * Envuelve la pantalla activa y le aplica un fade-in + leve slide-up cada vez que
 * cambia `screenKey`. Solo se anima la pantalla entrante (la saliente se desmonta al
 * instante), evitando montar dos veces pantallas pesadas como el mapa.
 *
 * Replica el patrón de animación ya usado en el resto del repo (Animated + timing +
 * interpolate con useNativeDriver). Respeta la preferencia de "reducir movimiento".
 */
const ScreenFade: React.FC<ScreenFadeProps> = ({ screenKey, children }) => {
  const anim = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  // Detectar la preferencia de accesibilidad "reducir movimiento".
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        // Ignorar: si falla la consulta, mantener la animación por defecto.
      });

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  // Reiniciar y ejecutar el fade-in cuando cambia la pantalla activa.
  useEffect(() => {
    if (reduceMotion) {
      anim.setValue(1);
      return;
    }

    anim.setValue(0);
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration: FADE_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();

    return () => {
      animation.stop();
    };
    // Solo depende de `screenKey` (y de la preferencia de movimiento): un re-render
    // con la misma pantalla no reinicia el fade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey, reduceMotion]);

  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: anim,
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [SLIDE_OFFSET, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
};

export default ScreenFade;
