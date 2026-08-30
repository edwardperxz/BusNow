import { ConfigContext, ExpoConfig } from 'expo/config';

// El retorno es parcial a propósito: `name` y `slug` (obligatorios en `ExpoConfig`) los aporta
// `app.json`, que Expo fusiona con lo que devuelva este archivo. Declarar `ExpoConfig` a secas hacía
// que TypeScript se quejara del spread de `config`, donde ambos campos son opcionales.
export default ({ config }: ConfigContext): Partial<ExpoConfig> => {
  const projectId = process.env.EXPO_PUBLIC_PROJECT_ID || '8c416071-7ede-4c04-ac94-bda93ae971ca';

  return {
    ...config,
    extra: {
      ...(config.extra || {}),
      eas: {
        ...(config.extra?.eas || {}),
        projectId,
      },
    },
    runtimeVersion: "1.0.0",
  };
};
