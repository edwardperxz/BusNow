import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

let handlerConfigured = false;

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export function configureNotificationHandler() {
  if (handlerConfigured) {
    return;
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  handlerConfigured = true;
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    return 'unsupported';
  }

  const permissions = await Notifications.getPermissionsAsync();
  if (permissions.granted) {
    return 'granted';
  }

  if (!permissions.canAskAgain) {
    return 'denied';
  }

  return permissions.status === Notifications.PermissionStatus.UNDETERMINED ? 'undetermined' : 'denied';
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    return 'unsupported';
  }

  const currentState = await getNotificationPermissionState();
  if (currentState === 'granted') {
    return currentState;
  }

  const permissions = await Notifications.requestPermissionsAsync();
  if (permissions.granted) {
    return 'granted';
  }

  if (!permissions.canAskAgain) {
    return 'denied';
  }

  return 'undetermined';
}

export async function scheduleLocalNotification(title: string, body: string) {
  if (Platform.OS === 'web') {
    return null;
  }

  const permissionState = await getNotificationPermissionState();
  if (permissionState !== 'granted') {
    return null;
  }

  return Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: 'default',
    },
    trigger: null,
  });
}
