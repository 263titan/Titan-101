// Hardware test global setup — validate lab environment
export default async function setup(): Promise<void> {
  if (!process.env['TITAN_LAB']) {
    throw new Error('Hardware tests must run in the hardware lab (set TITAN_LAB=true)');
  }
  console.log('🔧 Hardware lab environment confirmed');
  console.log(`   Lab host: ${process.env['TITAN_LAB_HOST'] ?? 'localhost'}`);
}
