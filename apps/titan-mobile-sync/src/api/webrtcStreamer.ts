import { FrameTransmissionPayload, DefectAreaPayload } from '../types/camera';

export class MobileVisionBridge {
  private ws: WebSocket | null = null;
  private isConnected = false;

  constructor(private daemonUrl: string) {}

  public connect(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`${this.daemonUrl}/vision-stream`);
      
      this.ws.onopen = () => {
        this.isConnected = true;
        console.log('[MobileSync] Connected to plotvision-engine bridge');
        resolve(true);
      };

      this.ws.onerror = (err) => {
        console.error('[MobileSync] Vision socket error:', err);
        reject(err);
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        console.log('[MobileSync] Disconnected from vision bridge');
      };
    });
  }

  public streamCameraFrame(payload: FrameTransmissionPayload): void {
    if (this.ws && this.isConnected) {
      this.ws.send(JSON.stringify({ type: 'CAMERA_FRAME', data: payload }));
    }
  }

  public pushRemnantToNester(defect: DefectAreaPayload): void {
    if (this.ws && this.isConnected) {
      this.ws.send(JSON.stringify({ type: 'PUSH_REMNANT_CANVAS', data: defect }));
    }
  }
}
