/**
 * Architecture test runner — cache keys, state machine, contracts.
 * Run: npm run test:arch
 */
import { runArchTests } from '../frontend/src/lib/archTests.ts';

async function main() {
  console.log('\n======================================================');
  console.log('ARCHITECTURE TESTS — cache keys, order state machine, contracts');
  console.log('======================================================\n');
  const result = await runArchTests();
  result.results.forEach((r) => {
    console.log(`${r.passed ? '✅' : '❌'} ${r.name} — ${r.details}`);
  });
  console.log(`\nTOTAL: ${result.total} | PASS: ${result.passed} | FAIL: ${result.failed}`);
  process.exit(result.failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
