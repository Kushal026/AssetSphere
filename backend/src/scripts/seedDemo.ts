import { closeDbPool } from '../config/db';
import { clearDemoData, getDemoStatus, seedDemoData } from '../services/demoSeedService';

async function main() {
  const mode = process.argv[2] || 'seed';

  if (mode === 'status') {
    const status = await getDemoStatus();
    console.log(JSON.stringify(status, null, 2));
  } else if (mode === 'clear') {
    const res = await clearDemoData();
    console.log('Cleared demo dataset:', JSON.stringify(res, null, 2));
  } else if (mode === 'seed') {
    const res = await seedDemoData();
    console.log('Loaded TechNova demo dataset:', JSON.stringify(res, null, 2));
  } else {
    console.error('Usage: tsx src/scripts/seedDemo.ts [seed|clear|status]');
    process.exitCode = 1;
  }

  await closeDbPool();
}

main().catch(async (err) => {
  console.error('Demo seed CLI error:', err instanceof Error ? err.message : err);
  await closeDbPool();
  process.exit(1);
});
