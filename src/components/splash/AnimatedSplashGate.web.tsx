import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  View,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

import { useAuth } from '../../context/AuthContext';

/**
 * Logo del splash. Reemplaza por el logo real de BusNow (PNG con transparencia).
 */
const LOGO = require('../../../assets/splash-icon.png');

/** Tamaño base del logo centrado (px) antes de la expansión. */
const LOGO_SIZE = 140;
/** Fondo negro absoluto del splash. */
const SPLASH_BACKGROUND = '#000000';

/** Duración del pop-in del logo al aparecer, en ms. */
const ENTRANCE_DURATION = 480;
/** Tiempo mínimo que el logo permanece visible antes de la explosión, en ms. */
const MIN_VISIBLE_MS = 1200;
/** Duración de la explosión de zoom, en ms. */
const REVEAL_DURATION = 820;

const { width, height } = Dimensions.get('window');
const SCREEN_DIAGONAL = Math.sqrt(width * width + height * height);
/** Escala final: desborda ampliamente la pantalla para revelar la interfaz. */
const MAX_SCALE = (SCREEN_DIAGONAL / LOGO_SIZE) * 2.6;

type SplashPhase = 'holding' | 'revealing' | 'done';

interface AnimatedSplashGateProps {
  children: React.ReactNode;
}

/**
 * Variante web del splash animado. `@react-native-masked-view/masked-view` no tiene
 * soporte fiable en web, así que en lugar del "ojo de cerradura" real usamos una
 * explosión por escala: la app se monta debajo (sin remontarse nunca) y encima hay
 * un overlay negro con el logo, que entra con pop-in y late mientras carga. Al
 * terminar la carga inicial (y cumplirse el tiempo mínimo visible), el logo se
 * expande con anticipación + easeInCubic y el overlay se desvanece, revelando la
 * interfaz. Luego el overlay se desmonta por completo.
 */
const AnimatedSplashGate: React.FC<AnimatedSplashGateProps> = ({ children }) => {
  const { loading } = useAuth();
  const [phase, setPhase] = useState<SplashPhase>('holding');
  const [minHoldElapsed, setMinHoldElapsed] = useState(false);

  const intro = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;

  const started = useRef(false);
  const reduceMotion = useRef(false);
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {
      // No-op en web; ignorar.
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
        // Ignorar.
      });

    Animated.timing(intro, {
      toValue: 1,
      duration: ENTRANCE_DURATION,
      easing: Easing.out(Easing.back(1.5)),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !cancelled && !started.current && !reduceMotion.current) {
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

  useEffect(() => {
    if (loading || !minHoldElapsed || started.current) {
      return;
    }
    started.current = true;
    pulseLoop.current?.stop();

    if (reduceMotion.current) {
      setPhase('done');
      return;
    }

    setPhase('revealing');
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: REVEAL_DURATION,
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

  const introScale = intro.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const revealScale = reveal.interpolate({
    inputRange: [0, 0.14, 1],
    outputRange: [1, 0.9, MAX_SCALE],
  });
  // El overlay se mantiene opaco durante la expansión y se desvanece al final.
  const overlayOpacity = reveal.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [1, 1, 0],
  });

  return (
    <View style={styles.root}>
      {/* La app siempre montada debajo: nunca se remonta. */}
      {children}

      {phase !== 'done' && (
        <Animated.View
          pointerEvents={phase === 'revealing' ? 'none' : 'auto'}
          style={[styles.overlay, { opacity: overlayOpacity }]}
        >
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
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
});

export default AnimatedSplashGate;
