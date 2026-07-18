import { createLogger } from '@titan/common';
import { useMobileSyncStore } from './core/store.js';
import { createNotificationService } from './core/notifications.js';
import { AppNavigator } from './navigation/AppNavigator.js';

const log = createLogger('mobilesync:ios');

const IOS_API_BASE_URL = process.env['TITAN_API_BASE_URL'] ?? 'https://api.titan.local';
const IOS_AUTH_TOKEN = process.env['TITAN_AUTH_TOKEN'] ?? '';

// TODO: iOS APNs platform-specific implementation required.
// Import @notifee/react-native and configure APNs credentials in Xcode.
// Call notifee.requestPermission() for notification authorization.
// Register APNs token via notifee.getDeviceToken() after registration succeeds.
// Handle foreground/background notification events via notifee.onForegroundEvent().

const notificationService = createNotificationService();

export async function initializeApp(): Promise<void> {
  log.info('Initializing titan-mobilesync-ios');

  useMobileSyncStore.getState().initApiClient(IOS_API_BASE_URL, IOS_AUTH_TOKEN);

  const granted = await notificationService.requestPermission();
  log.info('Notification permission', { granted });
}

export { AppNavigator, notificationService };
