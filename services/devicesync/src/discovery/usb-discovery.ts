export interface DiscoveredDevice {
  vendorId: number;
  productId: number;
  serialNumber: string;
  address: string;
}

export class UsbDiscovery {
  async scan(): Promise<DiscoveredDevice[]> {
    if (process.env['NODE_ENV'] === 'production') return [];
    return [
      { vendorId: 0x0403, productId: 0x6001, serialNumber: 'GS24-001', address: 'usb:0403:6001' },
    ];
  }
}
