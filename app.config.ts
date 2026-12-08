import { ConfigContext, ExpoConfig } from 'expo/config';
import { withEntitlementsPlist, withInfoPlist } from 'expo/config-plugins';

// La configuración estática vive en `app.json`; aquí solo va lo que depende del entorno.
// El retorno es parcial a propósito: `name` y `slug` (obligatorios en `ExpoConfig`) los aporta
// `app.json`, que Expo fusiona con lo que devuelva este archivo.
export default ({ config }: ConfigContext): Partial<ExpoConfig> => {
  // `react-native-maps` usa Google Maps en Android: sin esta clave el mapa no funciona en un build
  // propio. No es `EXPO_PUBLIC_*` porque solo se inyecta en el AndroidManifest al compilar.
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

  const isStoreLikeAndroidBuild =
    process.env.EAS_BUILD_PLATFORM === 'android' &&
    ['preview', 'production'].includes(process.env.EAS_BUILD_PROFILE ?? '');

  if (isStoreLikeAndroidBuild && !androidGoogleMapsApiKey) {
    throw new Error('Falta GOOGLE_MAPS_ANDROID_API_KEY en las variables de entorno de EAS (ver STORE.md).');
  }

  // Los plugins automáticos de Expo añaden el modo `fetch` (expo-task-manager) y el entitlement de
  // push (expo-notifications). La app no usa ninguno: solo ubicación en segundo plano y
  // notificaciones locales. Estos mods se registran antes que los de los plugins, así que se
  // ejecutan después y pueden retirarlos. Quitar si algún día se añade fetch o push remoto.
  let result = withInfoPlist(config as ExpoConfig, (mod) => {
    const modes: string[] = mod.modResults.UIBackgroundModes ?? [];
    mod.modResults.UIBackgroundModes = modes.filter((mode) => mode !== 'fetch');
    return mod;
  });
  result = withEntitlementsPlist(result, (mod) => {
    delete mod.modResults['aps-environment'];
    return mod;
  });

  return {
    ...result,
    plugins: [
      ...(result.plugins ?? []),
      ...(androidGoogleMapsApiKey
        ? [['react-native-maps', { androidGoogleMapsApiKey }] as [string, unknown]]
        : []),
    ],
  };
};
