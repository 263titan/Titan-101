import { createLogger } from '@titan/common';
import { useMobileSyncStore } from '../../titan-mobilesync-ios/src/core/store.js';
import { createNotificationService } from '../../titan-mobilesync-ios/src/core/notifications.js';
import { AppNavigator } from './navigation/AppNavigator.js';

const log = createLogger('mobilesync:android');

const ANDROID_API_BASE_URL = process.env['TITAN_API_BASE_URL'] ?? 'https://api.titan.local';
const ANDROID_AUTH_TOKEN = process.env['TITAN_AUTH_TOKEN'] ?? '';

// TODO: Android FCM platform-specific implementation required.
// Import @notifee/react-native and configure FCM via google-services.json.
// Call firebase.messaging().getToken() to obtain FCM registration token.
// Register FCM token with backend via notificationService.registerDevice(token).
// Handle notification events via notifee.onForegroundEvent() and background handler.

const notificationService = createNotificationService();

export async function initializeApp(): Promise<void> {
  log.info('Initializing titan-mobilesync-android');

  useMobileSyncStore.getState().initApiClient(ANDROID_API_BASE_URL, ANDROID_AUTH_TOKEN);

  const granted = await notificationService.requestPermission();
  log.info('Notification permission', { granted });
}

export { AppNavigator, notificationService };
