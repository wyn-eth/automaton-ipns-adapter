import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8' }).trim();
}

function maybeRun(cmd, args) {
  try {
    return { ok: true, out: run(cmd, args) };
  } catch (err) {
    const stderr = String(err?.stderr || '').trim();
    const stdout = String(err?.stdout || '').trim();
    const message = stderr || stdout || String(err?.message || err);
    return { ok: false, out: message };
  }
}

function toBool(v) {
  const s = String(v || '').toLowerCase();
  return ['true', '1', 'yes', 'y'].includes(s);
}

function normalizeName(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{1,20}$/.test(value)) {
    throw new Error('name must match ^[a-z0-9-]{1,20}$');
  }
  return value;
}

function normalizeCid(raw) {
  const value = String(raw || '').trim();
  if (!value) throw new Error('cid is required');
  return value;
}

function parseQuoted(s) {
  const t = String(s || '').trim();
  if (t.startsWith('"') && t.endsWith('"')) return t.slice(1, -1);
  return t;
}

function parseHexOrDecInt(s) {
  const t = String(s || '').trim().toLowerCase();
  if (t.startsWith('0x')) return BigInt(t);
  if (!t) return 0n;
  return BigInt(t);
}

function loadEnvFromFile(file) {
  if (!file || !existsSync(file)) return;
  const raw = readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const idx = t.indexOf('=');
    if (idx <= 0) continue;
    const k = t.slice(0, idx).trim();
    let v = t.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!(k in process.env)) process.env[k] = v;
  }
}

class CastAdapter {
  constructor(config) {
    this.rpcUrl = config.rpcUrl;
    this.contract = config.contractAddress;
    this.privateKey = config.privateKey || '';
    this.gateways = config.gateways || 'ipns.io,cid.run';
  }

  requirePk() {
    if (!this.privateKey) throw new Error('private key is required for write operations');
  }

  castCall(signature, ...args) {
    return run('cast', ['call', '--rpc-url', this.rpcUrl, this.contract, signature, ...args]);
  }

  castSend(signature, args, opts = {}) {
    this.requirePk();
    const sendArgs = ['send', '--rpc-url', this.rpcUrl, '--private-key', this.privateKey];
    if (opts.gasPrice) sendArgs.push('--gas-price', String(opts.gasPrice));
    if (opts.nonce != null) sendArgs.push('--nonce', String(opts.nonce));
    sendArgs.push('--json', this.contract, signature, ...args);
    if (opts.value != null) sendArgs.push('--value', String(opts.value));
    return maybeRun('cast', sendArgs);
  }

  getOwnerAddress() {
    this.requirePk();
    return run('cast', ['wallet', 'address', '--private-key', this.privateKey]);
  }

  getPendingNonce(address) {
    const out = run('cast', ['nonce', '--rpc-url', this.rpcUrl, '--block', 'pending', address]);
    return Number(out);
  }

  getGasPrice() {
    const out = maybeRun('cast', ['gas-price', '--rpc-url', this.rpcUrl]);
    if (!out.ok) return 1000000000n;
    return parseHexOrDecInt(out.out);
  }

  async sendWithRetries(signature, args, opts = {}) {
    const owner = this.getOwnerAddress();
    let nonce = this.getPendingNonce(owner);
    let gasPrice = this.getGasPrice();
    const attempts = Number(opts.attempts || 8);

    for (let i = 0; i < attempts; i += 1) {
      const res = this.castSend(signature, args, {
        value: opts.value,
        gasPrice,
        nonce
      });
      if (res.ok) return JSON.parse(res.out);

      const m = String(res.out || '').toLowerCase();
      if (m.includes('nonce too low') || m.includes('replacement transaction underpriced') || m.includes('already known') || m.includes('transaction was not confirmed within the timeout')) {
        nonce += 1;
        gasPrice = (gasPrice * 12n) / 10n + 1n;
        await sleep(1500);
        continue;
      }
      throw new Error(res.out);
    }

    throw new Error('send failed after retries');
  }

  makeGatewayUrls(name, gateways) {
    return String(gateways || this.gateways)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((domain) => `https://${name}.${domain}`);
  }

  isAvailable(name) {
    const out = this.castCall('isAvailable(string)(bool)', name);
    return toBool(parseQuoted(out));
  }

  getPrice(name, years) {
    return this.castCall('getPrice(string,uint8)(uint256)', name, String(years)).split(/\s+/)[0];
  }

  resolve(rawName) {
    const name = normalizeName(rawName);
    const out = this.castCall('resolve(string)(string)', name);
    return parseQuoted(out);
  }

  async ensureRegistered(rawName, years = 1) {
    const name = normalizeName(rawName);
    const y = Number(years);
    if (this.isAvailable(name) === false) {
      return { status: 'already-registered', txHash: null };
    }

    const price = this.getPrice(name, y);
    const tx = await this.sendWithRetries('register(string,uint8)', [name, String(y)], { value: price });
    return { status: 'registered', txHash: tx.transactionHash, price };
  }

  async setContentPointer(rawName, rawCid) {
    const name = normalizeName(rawName);
    const cid = normalizeCid(rawCid);
    const tx = await this.sendWithRetries('setCID(string,string)', [name, cid]);
    return { txHash: tx.transactionHash };
  }

  async publishMutableSite(input) {
    const name = normalizeName(input.name);
    const cid = normalizeCid(input.cid);
    const years = Number(input.years || 1);

    const register = await this.ensureRegistered(name, years);
    const set = await this.setContentPointer(name, cid);
    const resolvedCid = this.resolve(name);

    if (resolvedCid !== cid) {
      throw new Error(`post-write verification failed: expected ${cid}, got ${resolvedCid}`);
    }

    return {
      name,
      cid,
      resolvedCid,
      registerStatus: register.status,
      txHashes: [register.txHash, set.txHash].filter(Boolean),
      urls: this.makeGatewayUrls(name, input.gateways)
    };
  }
}

export function createAdapter(config) {
  return new CastAdapter(config);
}

export { loadEnvFromFile };
