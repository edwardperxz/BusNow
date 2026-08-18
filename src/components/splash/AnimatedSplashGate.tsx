import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  View,
} from 'react-native';
import MaskedView from '@react-native-masked-view/masked-view';
import * as SplashScreen from 'expo-splash-screen';

import { useAuth } from '../../context/AuthContext';
import { useGuestUsage } from '../../hooks/useGuestUsage';

/**
 * Logo usado como máscara del efecto "ojo de cerradura".
 * Reemplaza este asset por el logo real de BusNow (PNG con transparencia).
 */
const LOGO = require('../../../assets/splash-icon.png');

/** Tamaño base del logo centrado (px) antes de la expansión. */
const LOGO_SIZE = 140;
/** Fondo negro absoluto del splash, según el diseño solicitado. */
const SPLASH_BACKGROUND = '#000000';

/** Duración del pop-in del logo al aparecer, en ms. */
const ENTRANCE_DURATION = 480;
/** Tiempo mínimo que el logo permanece visible antes de la explosión, en ms. */
const MIN_VISIBLE_MS = 1200;
/** Duración de la explosión de zoom, en ms. */
const REVEAL_DURATION = 820;

const { width, height } = Dimensions.get('window');
/** Diagonal de la pantalla: referencia para escalar el logo más allá de sus límites. */
const SCREEN_DIAGONAL = Math.sqrt(width * width + height * height);
/**
 * Escala final del logo: lo bastante grande para que su silueta (y el relleno
 * final) desborde por completo la pantalla y revele la interfaz que hay detrás.
 */
const MAX_SCALE = (SCREEN_DIAGONAL / LOGO_SIZE) * 2.6;

type SplashPhase = 'holding' | 'revealing' | 'done';

interface AnimatedSplashGateProps {
  children: React.ReactNode;
}

/**
 * Envuelve el árbol de la app y muestra una pantalla de carga a pantalla completa
 * con fondo negro y el logotipo centrado. El logo entra con un pop-in y late
 * suavemente mientras la app carga. Cuando la carga interna inicial termina
 * (`AuthContext.loading === false`) y se cumple el tiempo mínimo visible, el logo
 * se expande —con una pequeña anticipación y una curva easeInCubic que acelera de
 * forma perceptible— actuando como máscara: la interfaz real, renderizada como hijo
 * del `MaskedView`, se revela por dentro de la silueta del logo (efecto tipo "ojo
 * de cerradura"). Toda la animación corre en el hilo nativo (`useNativeDriver`).
 * Al terminar, el overlay se desmonta y la app queda plenamente interactiva.
 *
 * Debe montarse dentro de `AuthProvider` porque consume `useAuth()`.
 */
const AnimatedSplashGate: React.FC<AnimatedSplashGateProps> = ({ children }) => {
  const { loading: authLoading } = useAuth();
  // Para invitados esperamos también el estado local del cupo de prueba (lectura
  // instantánea, sin red): así el mapa se revela ya sabiendo si el cupo está
  // agotado y no hay parpadeo mapa→banner. Para usuarios registrados `guestLoading`
  // es siempre false y el splash solo depende de la autenticación.
  const { loading: guestLoading } = useGuestUsage('eta');
  const loading = authLoading || guestLoading;
  const [phase, setPhase] = useState<SplashPhase>('holding');
  const [minHoldElapsed, setMinHoldElapsed] = useState(false);

  const intro = useRef(new Animated.Value(0)).current; // 0 → 1: entrada del logo
  const pulse = useRef(new Animated.Value(0)).current; // latido mientras carga
  const reveal = useRef(new Animated.Value(0)).current; // 0 → 1: explosión

  const started = useRef(false);
  const reduceMotion = useRef(false);
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);

  // Al montar: ocultar splash nativo, animar la entrada y arrancar el latido.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {
      // Ignorar: si ya estaba oculto, no es un error relevante.
    });

    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotion.current = enabled;
        if (enabled) {
          intro.setValue(1);
        }
      })
      .catch(() => {
        // Ignorar: mantener la animación por defecto si la consulta falla.
      });

    Animated.timing(intro, {
      toValue: 1,
      duration: ENTRANCE_DURATION,
      easing: Easing.out(Easing.back(1.5)), // pop-in con leve rebote
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !cancelled && !started.current && !reduceMotion.current) {
        // Latido sutil "vivo" hasta que empiece el revelado.
        pulseLoop.current = Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, {
              toValue: 1,
              duration: 900,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(pulse, {
              toValue: 0,
              duration: 900,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
        );
        pulseLoop.current.start();
      }
    });

    const timer = setTimeout(() => {
      if (!cancelled) {
        setMinHoldElapsed(true);
      }
    }, MIN_VISIBLE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      pulseLoop.current?.stop();
    };
  }, [intro, pulse]);

  // Disparar la explosión cuando la carga terminó Y se cumplió el tiempo mínimo.
  useEffect(() => {
    if (loading || !minHoldElapsed || started.current) {
      return;
    }
    started.current = true;
    pulseLoop.current?.stop();

    if (reduceMotion.current) {
      // Respetar "reducir movimiento": revelar sin animación.
      setPhase('done');
      return;
    }

    setPhase('revealing');
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: REVEAL_DURATION,
      // easeInCubic: aceleración perceptible de principio a fin, fuerte al final.
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) {
        setPhase('done');
      }
    });

    return () => {
      animation.stop();
    };
  }, [loading, minHoldElapsed, reveal]);

  // Overlay desmontado: la app queda plenamente interactiva.
  if (phase === 'done') {
    return <>{children}</>;
  }

  const introScale = intro.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  // Anticipación: leve compresión antes de estallar hacia MAX_SCALE.
  const revealScale = reveal.interpolate({
    inputRange: [0, 0.14, 1],
    outputRange: [1, 0.9, MAX_SCALE],
  });

  // En el tramo final, un relleno opaco completa la máscara para que la interfaz
  // se revele por completo sin importar la forma (huecos) del logo.
  const fillOpacity = reveal.interpolate({
    inputRange: [0, 0.8, 1],
    outputRange: [0, 0, 1],
  });

  return (
    <View style={styles.container}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <View style={styles.maskContainer}>
            <Animated.View
              pointerEvents="none"
              style={[styles.fill, { opacity: fillOpacity }]}
            />
            <Animated.Image
              source={LOGO}
              resizeMode="contain"
              style={[
                styles.logo,
                {
                  opacity: intro,
                  transform: [
                    { scale: introScale },
                    { scale: pulseScale },
                    { scale: revealScale },
                  ],
                },
              ]}
            />
          </View>
        }
      >
        {children}
      </MaskedView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: SPLASH_BACKGROUND,
  },
  maskContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  fill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#ffffff',
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
});

export default AnimatedSplashGate;
