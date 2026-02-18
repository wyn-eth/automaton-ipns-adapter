#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi

NAME="${NAME:-${1:-}}"
CID="${CID:-${2:-}}"
YEARS="${YEARS:-1}"

if [[ -z "$NAME" || -z "$CID" ]]; then
  echo "usage: NAME=<name> CID=<cid> [YEARS=1] ./automaton-hook.sh"
  echo "   or: ./automaton-hook.sh <name> <cid>"
  exit 1
fi

RPC_URL="${RPC_URL:-${IPNS_RPC_URL:-}}"
CONTRACT="${CONTRACT:-${IPNS_CONTRACT_ADDRESS:-}}"
PRIVATE_KEY="${PRIVATE_KEY:-${IPNS_PRIVATE_KEY:-}}"
GATEWAYS="${IPNS_GATEWAYS:-ipns.io,cid.run}"

if [[ -z "$RPC_URL" || -z "$CONTRACT" || -z "$PRIVATE_KEY" ]]; then
  echo "missing required env vars"
  echo "need RPC_URL(or IPNS_RPC_URL), CONTRACT(or IPNS_CONTRACT_ADDRESS), PRIVATE_KEY(or IPNS_PRIVATE_KEY)"
  exit 1
fi

node "$ROOT_DIR/src/cli.js" publish \
  --name "$NAME" \
  --cid "$CID" \
  --years "$YEARS" \
  --rpc "$RPC_URL" \
  --contract "$CONTRACT" \
  --pk "$PRIVATE_KEY" \
  --gateways "$GATEWAYS"
