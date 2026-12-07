# MoonPay signing service

Signs MoonPay checkout URLs for Banyan's **Add money** screen. It never touches money, cards or
customer accounts (MoonPay does). It only builds a checkout that can deliver **USDC on Base**
(`usdc_base`) to one address, the customer's personal deposit address, and signs it with the
MoonPay secret key, which never reaches the browser.

## How money reaches the Dollar Account

1. Banyan derives the customer's **deposit address**: the CREATE2 address of a `DepositForwarder`
   clone from the `DepositForwarderFactory` in `cyberdreadx/rougechain-node`. It is bound to the
   customer's ML-DSA-65 public key (recipient) and a **refund address**. Banyan derives the refund
   address from the customer's own recovery phrase (first Ethereum account, `m/44'/60'/0'/0/0`).
2. This service derives the same address itself, builds the MoonPay URL and signs it. The app
   refuses any URL that isn't a MoonPay checkout paying exactly the address it derived.
3. MoonPay delivers USDC on Base to the deposit address.
4. The node's **deposit sweeper** (`scripts/deposit-sweeper.ts`) calls `factory.sweep()`, which
   moves the USDC into RougeBridge for that recipient only. The bridge relayer credits **qUSDC**.

Funds at a deposit address can only go into RougeBridge for that customer, or back to the
customer's refund address. No key held by Banyan can move them.

## Run

Node 22.18+ (runs the TypeScript directly), from the repo root after `npm ci`:

```bash
MOONPAY_PUBLISHABLE_KEY=pk_test_... \
MOONPAY_SECRET_FILE=/run/secrets/moonpay-secret \
ONRAMP_FACTORY_MAINNET=0x... \
MOONPAY_ALLOWED_ORIGINS=https://banyan.rougechain.io \
STATE_DIRECTORY=/var/lib/banyan-moonpay \
node server/moonpay/server.ts
```

| Variable | Meaning |
|---|---|
| `MOONPAY_PUBLISHABLE_KEY` | `pk_test_…` (sandbox) or `pk_live_…` |
| secret key | file `$CREDENTIALS_DIRECTORY/moonpay-secret` (systemd `LoadCredential=`), or `MOONPAY_SECRET_FILE`, or `MOONPAY_SECRET_KEY`. Must match the publishable key's environment. |
| `ONRAMP_FACTORY_MAINNET` / `_TESTNET` | DepositForwarderFactory on Base / Base Sepolia |
| `MOONPAY_ALLOWED_ORIGINS` | comma-separated; default `https://banyan.rougechain.io` |
| `MOONPAY_IP_MATCH` | send `allowedIpAddress` (required by MoonPay to go live). Default: on for live keys |
| `MOONPAY_TRUST_PROXY` | read the buyer IP from `X-Real-IP` (default `true`; set by nginx) |
| `MOONPAY_REDIRECT_URL` | optional page MoonPay returns to |
| `MOONPAY_PORT` | default `5320`, loopback only |
| `STATE_DIRECTORY` | where `deposits.jsonl` (the sweeper feed) is kept |

Live keys are refused for the testnet network, so real money is never pointed at an address
derived from the Base Sepolia factory.

### nginx

```nginx
location /api/moonpay/ {
  proxy_pass http://127.0.0.1:5320;
  proxy_set_header X-Real-IP $remote_addr;
}
```

Never proxy `/internal/`.

### Sweeper

The sweeper reads deposit addresses from one service. Run a second sweeper instance for Banyan
with `ONRAMP_SERVICE_URL=http://127.0.0.1:5320`, the same `ONRAMP_FACTORY` and
`ROUGE_BRIDGE_ADDRESS`, and its own gas key. `GET /internal/deposits` here uses the same format
as the rougechain-node on-ramp service.

## Test

```bash
npm test
```

Checks the deposit address against the node's ethers vectors, the signature against MoonPay's
published test vector, request validation and the registry.
