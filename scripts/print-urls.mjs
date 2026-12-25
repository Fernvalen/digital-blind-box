#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const isRemote = args.includes('--remote');
const unclaimedOnly = args.includes('--unclaimed');
const outputJson = args.includes('--json');
const outputCsv = args.includes('--csv');

const baseUrlArg = args.find((arg) => arg.startsWith('--base-url='));
const rawBaseUrl = baseUrlArg
  ? baseUrlArg.slice('--base-url='.length)
  : (process.env.BASE_URL || 'http://localhost:8787');
const baseUrl = rawBaseUrl.replace(/\/+$/, '');

const whereClause = unclaimedOnly ? 'WHERE c.is_claimed = 0' : '';
const sql = `
  SELECT
    u.id AS user_id,
    u.access_token,
    c.code,
    c.is_claimed
  FROM users u
  LEFT JOIN claim_codes c ON c.user_id = u.id
  ${whereClause}
  ORDER BY u.id, c.code;
`.trim().replace(/\s+/g, ' ');

const commandArg = process.platform === 'win32' ? `"${sql}"` : sql;

const wranglerArgs = [
  'wrangler',
  'd1',
  'execute',
  'blindbox-db',
  isRemote ? '--remote' : '--local',
  '--json',
  '--command',
  commandArg
];

const result = spawnSync('npx', wranglerArgs, {
  encoding: 'utf8',
  shell: process.platform === 'win32'
});

if (result.error) {
  console.error('Failed to run wrangler:', result.error.message);
  process.exit(1);
}

if (result.status !== 0) {
  console.error(result.stderr || result.stdout || 'Wrangler exited with an error.');
  process.exit(result.status ?? 1);
}

let parsed;
try {
  parsed = JSON.parse(result.stdout);
} catch {
  console.error('Unexpected non-JSON output from wrangler:\n', result.stdout);
  process.exit(1);
}

const rows = Array.isArray(parsed) ? (parsed[0]?.results ?? []) : (parsed?.results ?? []);

if (rows.length === 0) {
  console.log('No matching users or claim codes found.');
  process.exit(0);
}

const enrichedRows = rows.map((row) => ({
  user_id: row.user_id,
  url: `${baseUrl}/?u=${encodeURIComponent(row.access_token)}`,
  code: row.code ?? null,
  status: row.code ? (row.is_claimed === 1 ? 'claimed' : 'unclaimed') : null
}));

if (outputJson) {
  console.log(JSON.stringify(enrichedRows, null, 2));
  process.exit(0);
}

if (outputCsv) {
  console.log('user_id,url,code,status');
  for (const row of enrichedRows) {
    console.log(`${row.user_id},${row.url},${row.code ?? ''},${row.status ?? ''}`);
  }
  process.exit(0);
}

// Group by user for clean copy-paste console output
const grouped = new Map();
for (const row of enrichedRows) {
  if (!grouped.has(row.user_id)) {
    grouped.set(row.user_id, { url: row.url, codes: [] });
  }
  if (row.code) {
    grouped.get(row.user_id).codes.push(`${row.code} (${row.status})`);
  }
}

console.log('');
for (const [userId, info] of grouped.entries()) {
  console.log(userId);
  console.log(`  URL:   ${info.url}`);
  console.log(`  Codes: ${info.codes.length ? info.codes.join(', ') : '(none)'}`);
  console.log('');
}
