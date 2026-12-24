#!/usr/bin/env node
/**
 * Doc 10 placeholder smoke test — gates staging→production promotion until
 * doc 11's real smoke suite (login + one CRUD flow per portal) lands, per
 * doc 10's own Dependencies note ("build the pipeline with a placeholder
 * smoke first ... then wire doc 11's suite"). Polls the gateway's aggregated
 * health rollup (doc 09: `GET /health`) until every upstream reports "up", or
 * fails after a timeout — never fabricates a pass.
 *
 * Usage:
 *   node scripts/smoke-test.mjs [--base-url http://localhost:8080] [--timeout-seconds 180] [--interval-seconds 5]
 *   SMOKE_BASE_URL=https://staging-api.rocketcrm.example.com node scripts/smoke-test.mjs
 */

function parseArgs(argv) {
  const args = { baseUrl: process.env.SMOKE_BASE_URL ?? 'http://localhost:8080', timeoutSeconds: 180, intervalSeconds: 5 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-url') args.baseUrl = argv[++i];
    else if (arg === '--timeout-seconds') args.timeoutSeconds = Number(argv[++i]);
    else if (arg === '--interval-seconds') args.intervalSeconds = Number(argv[++i]);
  }
  return args;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchHealth(baseUrl) {
  const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) {
    throw new Error(`gateway responded ${res.status}`);
  }
  return res.json();
}

function printRollup(body) {
  const services = Array.isArray(body.services) ? body.services : [];
  console.log(`  platform status: ${body.status}${body.profile ? ` (profile: ${body.profile})` : ''}`);
  for (const svc of services) {
    const flag = svc.status === 'up' ? '  ' : '! ';
    console.log(`  ${flag}${svc.name.padEnd(24)} ${svc.status}${svc.profile ? ` [${svc.profile}]` : ''}`);
  }
}

async function main() {
  const { baseUrl, timeoutSeconds, intervalSeconds } = parseArgs(process.argv.slice(2));
  const deadline = Date.now() + timeoutSeconds * 1_000;
  let lastError;
  let lastBody;

  console.log(`Smoke test: polling ${baseUrl}/health (timeout ${timeoutSeconds}s, every ${intervalSeconds}s)`);

  while (Date.now() < deadline) {
    try {
      const body = await fetchHealth(baseUrl);
      lastBody = body;
      if (body.status === 'up') {
        console.log('\nPASS — platform is up.');
        printRollup(body);
        process.exit(0);
      }
      console.log(`  status=${body.status}, retrying...`);
    } catch (err) {
      lastError = err;
      console.log(`  unreachable (${err instanceof Error ? err.message : String(err)}), retrying...`);
    }
    await sleep(intervalSeconds * 1_000);
  }

  console.error(`\nFAIL — platform did not report "up" within ${timeoutSeconds}s.`);
  if (lastBody) printRollup(lastBody);
  if (lastError) console.error(`Last error: ${lastError.message}`);
  process.exit(1);
}

void main();
