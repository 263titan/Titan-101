import { createLogger } from '@titan/common';

const log = createLogger('mobilesync:notifications');

// TODO: Platform-specific implementations required.
// iOS: Use @notifee/react-native with APNs credentials configured in Xcode.
// Android: Use @notifee/react-native with FCM credentials configured in google-services.json.

export interface NotificationPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface NotificationHandler {
  (notification: NotificationPayload): void;
}

export interface NotificationService {
  requestPermission(): Promise<boolean>;
  registerDevice(token: string): Promise<void>;
  onNotification(handler: NotificationHandler): () => void;
  showLocal(title: string, body: string): void;
}

export function createNotificationService(): NotificationService {
  return {
    async requestPermission(): Promise<boolean> {
      log.info('requestPermission called — platform stub');
      return true;
    },

    async registerDevice(token: string): Promise<void> {
      log.info('registerDevice called', { tokenLength: token.length });
    },

    onNotification(_handler: NotificationHandler): () => void {
      return () => { /* cleanup */ };
    },

    showLocal(title: string, body: string): void {
      log.info('showLocal called', { title, body });
    },
  };
}
