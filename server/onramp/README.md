# On-ramp service (Coinbase, MoonPay, manual USDC deposits)

Backs Banyan's **Add money** screen. It never touches money, cards or customer accounts. It only
creates checkouts that can deliver **USDC on Base** to one address, the customer's personal
deposit address:

- **Coinbase Onramp**: a single-use session token from the CDP API (`POST /onramp/v1/token`,
  Ed25519 JWT), locked to USDC on Base at the deposit address. Opens in a new tab. Mainnet only.
- **MoonPay**: a server-built `usdc_base` checkout URL signed with the MoonPay secret key.
  Embedded in the page.
- **Manual**: the customer sends USDC on Base from any wallet or exchange. The service only
  registers the address so the sweeper watches it.

Each provider is optional. Provider secrets never reach the browser.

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

## Run on Netlify (default)

`netlify/functions/onramp.ts` runs this API as a Netlify Function on the same site as the app,
at `/api/onramp/*`. The app calls it there by default, so no separate server, nginx or CORS setup
is needed. Deposit addresses are kept in Netlify Blobs.

Set these in **Netlify > Site configuration > Environment variables**. Mark the keys as secret
and scope them to Functions:

| Variable | Value |
|---|---|
| `ONRAMP_FACTORY_MAINNET` | DepositForwarderFactory address on Base. Also set `VITE_ONRAMP_FACTORY_MAINNET` to the same value (the app reads it at build time). |
| `COINBASE_CDP_KEY` | the whole CDP Secret API key JSON, on one line: `{"id":"…","privateKey":"…"}` (Ed25519). Turns Coinbase on. |
| `MOONPAY_PUBLISHABLE_KEY`, `MOONPAY_SECRET_KEY` | turns MoonPay on |
| `ONRAMP_FEED_SECRET` | a long random string (32+ characters). The deposit sweeper reads `https://banyan.rougechain.io/api/onramp-feed/<secret>/internal/deposits`, so set its `ONRAMP_SERVICE_URL` to `https://banyan.rougechain.io/api/onramp-feed/<secret>`. |

Redeploy after changing them. `GET /api/onramp/health` shows which options are on.

The buyer's IP (for Coinbase's `clientIp` and MoonPay's IP matching) comes from Netlify's
connection info, which clients can't forge.

## Run on your own server (alternative)

Node 22.18+ (runs the TypeScript directly), from the repo root after `npm ci`:

```bash
MOONPAY_PUBLISHABLE_KEY=pk_test_... \
MOONPAY_SECRET_FILE=/run/secrets/moonpay-secret \
ONRAMP_FACTORY_MAINNET=0x... \
ONRAMP_ALLOWED_ORIGINS=https://banyan.rougechain.io \
STATE_DIRECTORY=/var/lib/banyan-moonpay \
node server/onramp/server.ts
```

| Variable | Meaning |
|---|---|
| `MOONPAY_PUBLISHABLE_KEY` | `pk_test_…` (sandbox) or `pk_live_…`. Unset = MoonPay off |
| Coinbase CDP key | the downloaded CDP Secret API key JSON (`{"id","privateKey"}`, **Ed25519**): file `$CREDENTIALS_DIRECTORY/cdp-key`, or `COINBASE_CDP_KEY_FILE`, or `COINBASE_CDP_KEY`. Unset = Coinbase off |
| secret key | file `$CREDENTIALS_DIRECTORY/moonpay-secret` (systemd `LoadCredential=`), or `MOONPAY_SECRET_FILE`, or `MOONPAY_SECRET_KEY`. Must match the publishable key's environment. |
| `ONRAMP_FACTORY_MAINNET` / `_TESTNET` | DepositForwarderFactory on Base / Base Sepolia |
| `ONRAMP_ALLOWED_ORIGINS` | comma-separated; default `https://banyan.rougechain.io` |
| `MOONPAY_IP_MATCH` | send `allowedIpAddress` (required by MoonPay to go live). Default: on for live keys |
| `ONRAMP_TRUST_PROXY` | read the buyer IP from `X-Real-IP` (default `true`; set by nginx) |
| `MOONPAY_REDIRECT_URL` | optional page MoonPay returns to |
| `ONRAMP_PORT` | default `5320`, loopback only |
| `STATE_DIRECTORY` | where `deposits.jsonl` (the sweeper feed) is kept |

Live keys are refused for the testnet network, so real money is never pointed at an address
derived from the Base Sepolia factory.

### nginx

```nginx
location /api/onramp/ {
  proxy_pass http://127.0.0.1:5320;
  proxy_set_header X-Real-IP $remote_addr;
}
```

Never proxy `/internal/`.

### Sweeper

The sweeper reads deposit addresses from one service. Run a second sweeper instance for Banyan
with `ONRAMP_SERVICE_URL` pointing here (on Netlify: the feed URL above; on a server: `http://127.0.0.1:5320`), the same `ONRAMP_FACTORY` and
`ROUGE_BRIDGE_ADDRESS`, and its own gas key. `GET /internal/deposits` here uses the same format
as the rougechain-node on-ramp service.

## Test

```bash
npm test
```

Checks the deposit address against the node's ethers vectors, the signature against MoonPay's
published test vector, request validation and the registry.
