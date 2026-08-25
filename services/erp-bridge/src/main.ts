import { Server, ServerCredentials } from '@grpc/grpc-js';

class ERPBridgeService {
  private inkLevels = {
    CYAN: 100,
    MAGENTA: 100,
    YELLOW: 100,
    BLACK: 100
  };

  private pendingOrders: any[] = [];

  constructor() {
    console.log('[ERP Bridge] Initializing Supply Chain integration...');
  }

  public simulateTelemetry(inkUsed: { color: string, amount: number }) {
    if (this.inkLevels[inkUsed.color as keyof typeof this.inkLevels] !== undefined) {
      this.inkLevels[inkUsed.color as keyof typeof this.inkLevels] -= inkUsed.amount;
      
      console.log(`[ERP Bridge] ${inkUsed.color} ink level: ${this.inkLevels[inkUsed.color as keyof typeof this.inkLevels]}%`);

      if (this.inkLevels[inkUsed.color as keyof typeof this.inkLevels] < 20) {
        this.draftPurchaseOrder(inkUsed.color);
      }
    }
  }

  private draftPurchaseOrder(color: string) {
    const orderId = `PO-${Date.now()}`;
    const order = {
      orderId,
      item: `${color} Ink Cartridge (1L)`,
      quantity: 5,
      supplier: 'Titan Certified Supplies Inc.',
      status: 'DRAFTED'
    };
    this.pendingOrders.push(order);
    console.log(`[ERP Bridge] 🚨 LOW INK DETECTED! Drafted Purchase Order: ${JSON.stringify(order)}`);
  }

  public start() {
    // In a real implementation, this would connect to titandaemon's gRPC stream
    // and listen for Telemetry updates.
    console.log('[ERP Bridge] Service active. Listening for telemetry...');
    
    // Simulating usage over time
    setInterval(() => {
      this.simulateTelemetry({ color: 'CYAN', amount: 5 });
    }, 15000);
  }
}

const service = new ERPBridgeService();
service.start();