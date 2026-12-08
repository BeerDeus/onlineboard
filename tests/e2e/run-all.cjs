// Lance les scenarios e2e les uns apres les autres et resume le resultat.
// Usage : node tests/e2e/run-all.cjs [prefixes...]   ex. node tests/e2e/run-all.cjs 02 09 14
// Prerequis : emulateurs Firebase + Vite en mode emulateurs (voir README).
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const only = process.argv.slice(2);
const scripts = fs
  .readdirSync(dir)
  .filter((f) => /^\d\d-.+\.cjs$/.test(f))
  .filter((f) => !only.length || only.some((p) => f.startsWith(p)))
  .sort();
const TIMEOUT = Number(process.env.E2E_TIMEOUT_MS || 10 * 60 * 1000);

function runOne(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(dir, file)], { env: process.env });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      out += `\nInterrompu apres ${TIMEOUT / 1000} s`;
      child.kill('SIGKILL');
    }, TIMEOUT);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ file, code, seconds: Math.round((Date.now() - started) / 1000), out });
    });
  });
}

(async () => {
  const results = [];
  for (const file of scripts) {
    process.stdout.write(`▶ ${file} … `);
    const r = await runOne(file);
    results.push(r);
    console.log(r.code === 0 ? `ok (${r.seconds} s)` : `ECHEC (${r.seconds} s)`);
    if (r.code !== 0) console.log(r.out.split('\n').slice(-25).join('\n'));
  }
  const failed = results.filter((r) => r.code !== 0);
  console.log(`\n${results.length - failed.length}/${results.length} scenarios reussis`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map((r) => `| ${r.file} | ${r.code === 0 ? '✅' : '❌'} | ${r.seconds} s |`);
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## E2E\n\n| Scenario | Resultat | Duree |\n|---|---|---|\n${rows.join('\n')}\n`,
    );
  }
  process.exit(failed.length ? 1 : 0);
})();
