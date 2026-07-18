export class EthernetDiscovery {
  async scan(_subnet?: string): Promise<Array<{ address: string; port: number; vendor: string }>> {
    if (process.env['NODE_ENV'] === 'production') return [];
    return [
      { address: '192.168.1.50', port: 9100, vendor: 'Mimaki' },
      { address: '192.168.1.51', port: 9100, vendor: 'HP' },
    ];
  }
}
