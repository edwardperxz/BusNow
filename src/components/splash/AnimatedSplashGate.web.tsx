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
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { BRAND_LOCKUP, BRAND_LOCKUP_ASPECT_RATIO } from '../brand/BrandLogo';
import { useAuth } from '../../context/AuthContext';

/** Logo del splash: versión blanca, sobre el verde de marca. */
const LOGO = BRAND_LOCKUP.dark;

/** Sonidos de la animación. */
/** Rebobina y reproduce. expo-audio separa el seek de la reproducción. */
function playFromStart(player: AudioPlayer | null) {
  if (!player) return;
  try {
    player.seekTo(0);
    player.play();
  } catch {
    // El audio es decorativo: si falla, el splash continúa.
  }
}

const HORN_SOUND = require('../../../assets/sounds/bus-horn.wav');
const ENGINE_SOUND = require('../../../assets/sounds/bus-engine.wav');

/** Ancho base del logo centrado (px). */
const LOGO_WIDTH = 190;
/** Alto correspondiente. */
const LOGO_HEIGHT = Math.round(LOGO_WIDTH / BRAND_LOCKUP_ASPECT_RATIO);
/** Verde de marca: el mismo del splash nativo (app.json), para que no haya salto de color. */
const SPLASH_BACKGROUND = '#003D2D';

/** Duración del pop-in, en ms. */
const ENTRANCE_DURATION = 480;
/** Tiempo mínimo visible, en ms. */
const MIN_VISIBLE_MS = 1200;
/** Duración del pito, en ms. */
const HONK_DURATION = 280;
/** Duración del desplazamiento, más suave. */
const DRIVE_DURATION = 900;

const { width: SCREEN_WIDTH } = Dimensions.get('window');
/** Distancia total para salir de pantalla por la izquierda. */
const DRIVE_DISTANCE = -(SCREEN_WIDTH + LOGO_WIDTH * 1.5);

type SplashPhase = 'holding' | 'honking' | 'driving' | 'done';

interface AnimatedSplashGateProps {
  children: React.ReactNode;
}

/**
 * Variante web del splash con sonidos y movimiento hacia la derecha.
 */
const AnimatedSplashGate: React.FC<AnimatedSplashGateProps> = ({ children }) => {
  const { loading } = useAuth();
  const [phase, setPhase] = useState<SplashPhase>('holding');
  const [minHoldElapsed, setMinHoldElapsed] = useState(false);

  const intro = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const honk = useRef(new Animated.Value(0)).current;
  const drive = useRef(new Animated.Value(0)).current;

  const started = useRef(false);
  const reduceMotion = useRef(false);
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);

  const hornSound = useRef<AudioPlayer | null>(null);
  const engineSound = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});

    // `createAudioPlayer` es síncrono y no arranca solo: sustituye a `Audio.Sound.createAsync`
    // de expo-av, retirado en el SDK 57.
    try {
      hornSound.current = createAudioPlayer(HORN_SOUND);
      engineSound.current = createAudioPlayer(ENGINE_SOUND);
    } catch {
      // Sin audio el splash sigue funcionando igual; no es motivo para romper el arranque.
    }

    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotion.current = enabled;
        if (enabled) {
          intro.setValue(1);
        }
      })
      .catch(() => {});

    Animated.timing(intro, {
      toValue: 1,
      duration: ENTRANCE_DURATION,
      easing: Easing.out(Easing.back(1.5)),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !cancelled && !reduceMotion.current) {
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
      hornSound.current?.remove();
      engineSound.current?.remove();
    };
  }, [intro]);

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

    setPhase('honking');

    playFromStart(hornSound.current);

    const honkAnim = Animated.sequence([
      Animated.timing(honk, {
        toValue: 1,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(honk, {
        toValue: 0,
        duration: 80,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(honk, {
        toValue: 0,
        duration: 120,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    honkAnim.start(({ finished }) => {
      if (finished) {
        setPhase('driving');

        playFromStart(engineSound.current);

        const driveAnim = Animated.timing(drive, {
          toValue: 1,
          duration: DRIVE_DURATION,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        });

        driveAnim.start(({ finished: driveFinished }) => {
          if (driveFinished) {
            setPhase('done');
          }
        });
      }
    });

    return () => {
      honkAnim.stop();
    };
  }, [loading, minHoldElapsed, honk, drive]);

  const introScale = intro.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  // Rebote de escala del "pito" — más suave
  const honkScale = honk.interpolate({
    inputRange: [0, 0.3, 0.6, 1],
    outputRange: [1.0, 1.10, 0.95, 1.0],
  });
  // Micro-vibración horizontal
  const honkShake = honk.interpolate({
    inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
    outputRange: [0, 3, -3, 2, -1, 0],
  });
  // Desplazamiento hacia la izquierda
  const driveTranslateX = drive.interpolate({
    inputRange: [0, 1],
    outputRange: [0, DRIVE_DISTANCE],
  });
  // Escala sutil de perspectiva
  const driveScale = drive.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.92],
  });
  // Fade del overlay
  const overlayOpacity = drive.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [1, 0.3, 0],
  });

  // Transformaciones en orden
  const logoTransform = [
    { scale: introScale },
    { scale: pulseScale },
    { scale: honkScale },
    { translateX: honkShake },
    { translateX: driveTranslateX },
    { scale: driveScale },
  ];

  return (
    <View style={styles.root}>
      {children}

      {phase !== 'done' && (
        <Animated.View
          pointerEvents={phase === 'driving' || phase === 'honking' ? 'none' : 'auto'}
          style={[styles.overlay, { opacity: overlayOpacity }]}
        >
          <Animated.View
            style={StyleSheet.absoluteFill}
          >
            <View style={[StyleSheet.absoluteFill, { backgroundColor: SPLASH_BACKGROUND }]} />
          </Animated.View>
          <Animated.Image
            source={LOGO}
            resizeMode="contain"
            style={[styles.logo, { opacity: intro, transform: logoTransform }]}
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
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: LOGO_WIDTH,
    height: LOGO_HEIGHT,
  },
});

export default AnimatedSplashGate;
