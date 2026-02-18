#!/usr/bin/env node
import { resolve as resolvePath } from 'node:path';
import { createAdapter, loadEnvFromFile } from './adapter.js';

function usage() {
  console.log(`automaton-ipns <command> [options]

Commands:
  publish   Register-if-needed, setCID, verify resolve
  register  Register name only
  resolve   Read CID for a name

Options:
  --name <name>
  --cid <cid>
  --years <n>            default: 1
  --rpc <url>            default: IPNS_RPC_URL
  --contract <address>   default: IPNS_CONTRACT_ADDRESS
  --pk <privateKey>      default: IPNS_PRIVATE_KEY
  --chain <id>           accepted for interface parity
  --gateways <csv>       default: IPNS_GATEWAYS (ipns.io,cid.run)
  --env <file>           load env file (default: .env)
  --json
`);
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
      continue;
    }
    out[key] = next;
    i += 1;
  }
  return out;
}

function getCfg(args, key, envKey, fallback = undefined) {
  return args[key] ?? process.env[envKey] ?? fallback;
}

function printResult(result, asJson) {
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (result?.name) console.log(`name: ${result.name}`);
  if (result?.cid) console.log(`cid: ${result.cid}`);
  if (result?.resolvedCid) console.log(`resolved: ${result.resolvedCid}`);
  if (result?.registerStatus) console.log(`register: ${result.registerStatus}`);
  if (result?.txHash) console.log(`tx: ${result.txHash}`);
  if (Array.isArray(result?.txHashes) && result.txHashes.length) {
    console.log('txs:');
    for (const hash of result.txHashes) console.log(`  ${hash}`);
  }
  if (Array.isArray(result?.urls) && result.urls.length) {
    console.log('urls:');
    for (const url of result.urls) console.log(`  ${url}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (!cmd || ['-h', '--help', 'help'].includes(cmd)) {
    usage();
    process.exit(0);
  }

  const envPath = resolvePath(process.cwd(), String(args.env || '.env'));
  loadEnvFromFile(envPath);

  const rpcUrl = getCfg(args, 'rpc', 'IPNS_RPC_URL');
  const contractAddress = getCfg(args, 'contract', 'IPNS_CONTRACT_ADDRESS');
  const privateKey = getCfg(args, 'pk', 'IPNS_PRIVATE_KEY', '');
  const gateways = getCfg(args, 'gateways', 'IPNS_GATEWAYS', 'ipns.io,cid.run');

  if (!rpcUrl || !contractAddress) {
    throw new Error('missing rpc/contract; set IPNS_RPC_URL and IPNS_CONTRACT_ADDRESS or pass --rpc --contract');
  }

  const adapter = createAdapter({ rpcUrl, contractAddress, privateKey, gateways });
  const name = args.name;
  const years = Number(args.years || 1);
  const asJson = Boolean(args.json);

  if (cmd === 'publish') {
    if (!name || !args.cid) throw new Error('publish requires --name and --cid');
    const out = await adapter.publishMutableSite({ name, cid: args.cid, years, gateways });
    printResult(out, asJson);
    return;
  }

  if (cmd === 'register') {
    if (!name) throw new Error('register requires --name');
    const out = await adapter.ensureRegistered(name, years);
    printResult({ name, years, ...out, urls: adapter.makeGatewayUrls(name, gateways) }, asJson);
    return;
  }

  if (cmd === 'resolve') {
    if (!name) throw new Error('resolve requires --name');
    const cid = adapter.resolve(name);
    printResult({ name, cid, urls: adapter.makeGatewayUrls(name, gateways) }, asJson);
    return;
  }

  throw new Error(`unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
