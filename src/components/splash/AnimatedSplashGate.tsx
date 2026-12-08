import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { BRAND_LOCKUP, BRAND_LOCKUP_ASPECT_RATIO } from '../brand/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useGuestUsage } from '../../hooks/useGuestUsage';
import { Brand } from '../../styles/colors';

/** Logo del splash: versión blanca, sobre el verde de marca. */
const LOGO = BRAND_LOCKUP.dark;

const SOUNDS = {
  arrive: require('../../../assets/sounds/bus-arrive.wav'),
  horn: require('../../../assets/sounds/bus-horn.wav'),
  depart: require('../../../assets/sounds/bus-depart.wav'),
};
type SoundName = keyof typeof SOUNDS;

const LOGO_WIDTH = 200;
const LOGO_HEIGHT = Math.round(LOGO_WIDTH / BRAND_LOCKUP_ASPECT_RATIO);

const ARRIVE_MS = 900;
/** Tiempo mínimo antes de arrancar: llegada + un momento para leer el saludo. */
const MIN_VISIBLE_MS = 1400;
/** Si la sesión no responde, se entra igual: el splash nunca debe atrapar a nadie. */
const MAX_WAIT_MS = 8000;
const HONK_MS = 450;
const DEPART_MS = 750;
/** Cada cuánto cambia el mensaje cuando la carga se alarga. */
const MESSAGE_MS = 1700;

const TRACK_WIDTH = 200;
/** Posición (0..1) de las paradas de la mini ruta. */
const STOPS = [0, 1 / 3, 2 / 3, 1];
const MESSAGE_KEYS = ['splash.onTheWay', 'splash.checkingRoutes', 'splash.boarding', 'splash.almostThere'];

// En web `useNativeDriver` no existe y solo produce avisos en consola.
const NATIVE = Platform.OS !== 'web';

function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 12) return 'splash.goodMorning';
  if (hour >= 12 && hour < 19) return 'splash.goodAfternoon';
  return 'splash.goodEvening';
}

interface AnimatedSplashGateProps {
  children: React.ReactNode;
}

/**
 * Splash "tu bus llega a la parada": el bus se acerca y frena, saluda según la hora, una mini
 * ruta avanza mientras carga la sesión y, al terminar, pita dos veces y arranca llevándose la
 * cortina verde. Tocar la pantalla lo adelanta.
 *
 * El logo solo se traslada y escala de forma uniforme (ver `assets/brand/README.md`).
 * Debe montarse dentro de `SettingsProvider` y `AuthProvider`.
 */
const AnimatedSplashGate: React.FC<AnimatedSplashGateProps> = ({ children }) => {
  const { loading: authLoading } = useAuth();
  const { loading: guestLoading } = useGuestUsage('eta');
  const { t } = useSettings();
  const { width } = useWindowDimensions();
  const loading = authLoading || guestLoading;

  /** `null` mientras no se conoce la preferencia: nada se mueve ni suena todavía. */
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [minElapsed, setMinElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  const [messageIndex, setMessageIndex] = useState(0);
  const [greeting] = useState(() => greetingKey(new Date().getHours()));

  const arrive = useRef(new Animated.Value(0)).current;
  const idle = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const honk = useRef(new Animated.Value(0)).current;
  const depart = useRef(new Animated.Value(0)).current;
  const players = useRef<Partial<Record<SoundName, AudioPlayer>>>({});

  const play = (name: SoundName) => {
    // Los navegadores bloquean el audio hasta que el usuario toca la página: intentarlo antes
    // solo deja un error sin capturar en consola.
    if (Platform.OS === 'web' && !(globalThis.navigator as any)?.userActivation?.hasBeenActive) return;
    try {
      players.current[name]?.play();
    } catch {
      // El audio es decorativo: si falla, el splash continúa.
    }
  };

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});

    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((enabled) => active && setReduceMotion(enabled));

    const minTimer = setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS);
    const maxTimer = setTimeout(() => setTimedOut(true), MAX_WAIT_MS);

    return () => {
      active = false;
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  // Llegada: sonidos, acercamiento, motor al ralentí y avance de la ruta.
  useEffect(() => {
    if (reduceMotion === null) return;
    if (reduceMotion) {
      arrive.setValue(1);
      return;
    }

    let active = true;
    // Respeta el modo silencio y no corta la música que el usuario ya esté oyendo.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
      .catch(() => {})
      .then(() => {
        if (!active) return;
        try {
          for (const name of Object.keys(SOUNDS) as SoundName[]) {
            players.current[name] = createAudioPlayer(SOUNDS[name]);
          }
        } catch {
          // Sin audio el splash sigue funcionando igual.
        }
        play('arrive');
      });

    const bob = Animated.loop(
      Animated.sequence([
        Animated.timing(idle, { toValue: 1, duration: 340, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
        Animated.timing(idle, { toValue: 0, duration: 340, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      ]),
    );
    const entrance = Animated.sequence([
      Animated.timing(arrive, { toValue: 1, duration: ARRIVE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }),
      bob,
    ]);
    // Avanza sin llegar al final: la última parada se alcanza solo cuando todo está listo.
    const route = Animated.timing(progress, {
      toValue: 0.85,
      duration: 3200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: NATIVE,
    });
    entrance.start();
    route.start();

    return () => {
      active = false;
      entrance.stop();
      route.stop();
    };
  }, [reduceMotion, arrive, idle, progress]);

  // La salida es de un solo sentido: aunque `loading` vuelva a cambiar, ya no se interrumpe.
  useEffect(() => {
    if (reduceMotion !== null && minElapsed && (!loading || timedOut)) {
      setLeaving(true);
    }
  }, [reduceMotion, minElapsed, loading, timedOut]);

  useEffect(() => {
    if (!leaving) return;

    if (reduceMotion) {
      Animated.timing(depart, { toValue: 1, duration: 250, useNativeDriver: NATIVE }).start(() => setDone(true));
      return;
    }

    idle.stopAnimation();
    play('horn');
    Animated.parallel([
      Animated.timing(honk, { toValue: 1, duration: HONK_MS, easing: Easing.linear, useNativeDriver: NATIVE }),
      Animated.timing(progress, { toValue: 1, duration: 300, useNativeDriver: NATIVE }),
    ]).start(() => {
      play('depart');
      Animated.timing(depart, {
        toValue: 1,
        duration: DEPART_MS,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: NATIVE,
      }).start(() => setDone(true));
    });
  }, [leaving, reduceMotion, honk, depart, idle, progress]);

  useEffect(() => {
    if (leaving) return;
    const timer = setInterval(
      () => setMessageIndex((index) => Math.min(index + 1, MESSAGE_KEYS.length - 1)),
      MESSAGE_MS,
    );
    return () => clearInterval(timer);
  }, [leaving]);

  // Los reproductores se liberan con margen para que la cola del sonido de salida no se corte.
  useEffect(() => {
    if (!done) return;
    const release = () => {
      Object.values(players.current).forEach((player) => player?.remove());
      players.current = {};
    };
    const timer = setTimeout(release, 800);
    return () => {
      clearTimeout(timer);
      release();
    };
  }, [done]);

  const still = reduceMotion === true;

  // El bus viene "de lejos" siguiendo la perspectiva del logo: arriba a la derecha → centro.
  // Empieza pequeño, cerca del tamaño que tiene en el splash nativo, para que no haya salto.
  const busTransform = [
    { translateX: arrive.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
    { translateY: arrive.interpolate({ inputRange: [0, 0.82, 0.92, 1], outputRange: [-22, 4, -3, 0] }) },
    { translateY: idle.interpolate({ inputRange: [0, 1], outputRange: [0, -2.5] }) },
    // Saltito con cada toque del pito.
    { translateY: honk.interpolate({ inputRange: [0, 0.12, 0.3, 0.5, 0.75, 1], outputRange: [0, -10, 0, -14, 0, 0] }) },
    // Arranca hacia donde mira (abajo a la izquierda), tomando antes un poco de impulso.
    { translateX: still ? 0 : depart.interpolate({ inputRange: [0, 0.22, 1], outputRange: [0, 18, -width * 0.7] }) },
    { translateY: still ? 0 : depart.interpolate({ inputRange: [0, 0.22, 1], outputRange: [0, -8, 90] }) },
    { scale: arrive.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) },
    { scale: still ? 1 : depart.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) },
  ];

  const curtainStyle = still
    ? { opacity: depart.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : { transform: [{ translateX: depart.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0, -width] }) }] };

  const honkLines = {
    opacity: honk.interpolate({ inputRange: [0, 0.08, 0.3, 0.42, 0.8, 1], outputRange: [0, 1, 0.2, 1, 0.8, 0] }),
    transform: [{ scale: honk.interpolate({ inputRange: [0, 0.3, 0.38, 1], outputRange: [0.6, 1.1, 0.7, 1.25] }) }],
  };

  return (
    <View style={styles.root}>
      {children}

      {!done && (
        <Animated.View
          pointerEvents={leaving ? 'none' : 'auto'}
          style={[styles.curtain, curtainStyle]}
        >
          <Pressable style={styles.stage} onPress={() => setMinElapsed(true)}>
            <Animated.View style={[styles.bus, { transform: busTransform }]}>
              <Animated.Image source={LOGO} resizeMode="contain" style={styles.logo} />
              <Animated.View style={[styles.honkLines, honkLines]}>
                <View style={[styles.honkLine, { top: 2, left: 8, transform: [{ rotate: '40deg' }] }]} />
                <View style={[styles.honkLine, { top: 20, left: 0 }]} />
                <View style={[styles.honkLine, { top: 38, left: 8, transform: [{ rotate: '-40deg' }] }]} />
              </Animated.View>
            </Animated.View>

            <View style={styles.info} accessibilityLiveRegion="polite">
              <Text style={styles.title}>{t(leaving ? 'splash.letsGo' : greeting)}</Text>
              <Text style={styles.message}>{t(leaving ? 'splash.enjoyTrip' : MESSAGE_KEYS[messageIndex])}</Text>

              {!still && (
                <View style={styles.track}>
                  <View style={styles.rail}>
                    <Animated.View
                      style={[
                        styles.railFill,
                        { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-TRACK_WIDTH, 0] }) }] },
                      ]}
                    />
                  </View>
                  {STOPS.map((stop) => (
                    <View key={stop} style={[styles.stop, { left: stop * TRACK_WIDTH - 6 }]}>
                      <Animated.View
                        style={[
                          styles.stopLit,
                          {
                            opacity:
                              stop === 0
                                ? 1
                                : progress.interpolate({
                                    inputRange: [stop - 0.04, stop],
                                    outputRange: [0, 1],
                                    extrapolate: 'clamp',
                                  }),
                          },
                        ]}
                      />
                    </View>
                  ))}
                  <Animated.View
                    style={[
                      styles.marker,
                      { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, TRACK_WIDTH] }) }] },
                    ]}
                  />
                </View>
              )}
            </View>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  curtain: {
    ...StyleSheet.absoluteFill,
    // Mismo verde que el splash nativo (app.json), para que no haya salto de color.
    backgroundColor: Brand.green700,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bus: {
    width: LOGO_WIDTH,
    height: LOGO_HEIGHT,
  },
  logo: {
    width: LOGO_WIDTH,
    height: LOGO_HEIGHT,
  },
  honkLines: {
    position: 'absolute',
    left: -34,
    top: LOGO_HEIGHT * 0.42,
    width: 28,
    height: 42,
  },
  honkLine: {
    position: 'absolute',
    width: 18,
    height: 4,
    borderRadius: 2,
    backgroundColor: Brand.amber300,
  },
  info: {
    position: 'absolute',
    top: '50%',
    marginTop: LOGO_HEIGHT / 2 + 28,
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  title: {
    fontFamily: 'BarlowCondensed_700Bold',
    fontSize: 32,
    color: Brand.white,
    textAlign: 'center',
  },
  message: {
    marginTop: 2,
    fontSize: 15,
    color: Brand.green100,
    textAlign: 'center',
  },
  track: {
    width: TRACK_WIDTH,
    height: 16,
    marginTop: 22,
  },
  rail: {
    position: 'absolute',
    top: 6,
    width: TRACK_WIDTH,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: Brand.green600,
  },
  railFill: {
    width: TRACK_WIDTH,
    height: 4,
    backgroundColor: Brand.amber300,
  },
  stop: {
    position: 'absolute',
    top: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: Brand.green600,
  },
  stopLit: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Brand.amber300,
  },
  marker: {
    position: 'absolute',
    top: 0,
    left: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: Brand.white,
    backgroundColor: Brand.amber500,
  },
});

export default AnimatedSplashGate;
