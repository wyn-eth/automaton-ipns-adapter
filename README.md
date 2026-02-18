# automaton-ipns-adapter

Standalone adapter that makes Automaton-compatible outputs mutable via your IPNS registry contract.

No npm dependencies. Uses local `cast` (Foundry).

## Requirements

- `cast` installed and on PATH
- RPC URL
- registry contract address
- private key for write commands

## Configure

```bash
cd /Users/guy3/Documents/guy3/automaton-ipns-adapter
cp .env.example .env
```

## CLI

### Publish (register-if-needed + setCID + verify)

```bash
node src/cli.js publish --name alice --cid bafybeih... --years 1
```

### Register only

```bash
node src/cli.js register --name alice --years 1
```

### Resolve

```bash
node src/cli.js resolve --name alice
```

### JSON output

```bash
node src/cli.js publish --name alice --cid bafybeih... --json
```

## Function-level API

From `src/adapter.js`:

- `createAdapter(config)`
- adapter methods:
  - `ensureRegistered(name, years)`
  - `setContentPointer(name, cid)`
  - `resolve(name)`
  - `publishMutableSite({ name, cid, years, gateways })`

## Automaton hook example

```bash
CID="bafybeih..."
NAME="alice"
node /Users/guy3/Documents/guy3/automaton-ipns-adapter/src/cli.js publish --name "$NAME" --cid "$CID"
```

## Hook script (recommended)

Use the included wrapper so Automaton only needs to pass `NAME` and `CID`.

```bash
cd /Users/guy3/Documents/guy3/automaton-ipns-adapter
NAME="alice" CID="bafybeih..." ./automaton-hook.sh
```

Positional form:

```bash
cd /Users/guy3/Documents/guy3/automaton-ipns-adapter
./automaton-hook.sh alice bafybeih...
```

The hook reads `.env` by default (or `ENV_FILE=/path/to/env`).
