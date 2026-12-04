const { spawnSync } = require('node:child_process');

const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run this gate through npm run release:check so the npm CLI path is available.');
const npmCheck = args => [process.execPath, [npmCli, ...args]];
const checks = [
  [process.execPath, ['scripts/validate-budget.cjs']],
  npmCheck(['test']),
  npmCheck(['run', 'typecheck']),
  npmCheck(['run', 'lint']),
  [process.execPath, ['scripts/audit-native-translations.cjs']],
  [process.execPath, ['scripts/audit-farmer-facing-literals.cjs']],
  [process.execPath, ['scripts/release-static-audit.cjs']],
  npmCheck(['run', 'build']),
];

for (const [command, args] of checks) {
  console.log(`\n[release:check] ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: process.cwd(), stdio: 'inherit', shell: false });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('\n[release:check] PASS. Run npm run test:e2e separately against the production build.');
