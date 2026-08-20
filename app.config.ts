import { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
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
