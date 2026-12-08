# Banyan

**Balanced banking made simple.**

Banyan is a consumer banking app for RougeChain. It's built to feel like a mainstream bank app (Chase or Wells Fargo style), with an iOS Liquid Glass look. Your keys stay on your device, and every payment is signed with post-quantum cryptography.

## What it does

- **Accounts:** Dollar Account (qUSDC), XRGE Account, Bitcoin Holdings (qBTC), Ethereum Holdings (qETH) and the other tokens listed on RougeChain. USD values are estimated from on-chain AMM pools.
- **Add money:** buy dollars by card through Coinbase Onramp or MoonPay, or send USDC on Base from any wallet or exchange. Everything goes to the customer's personal USDC deposit address on Base, which can only forward into RougeBridge for that customer; the bridge credits qUSDC to the Dollar Account. Needs the service in [`server/onramp`](server/onramp/README.md) and a deployed DepositForwarderFactory. Without them the screen shows "coming soon".
- **Pay & Transfer:** send any token, with a review step before signing. **Receive** shows a QR code and the account number. **Activity** has search, filters and CSV export.
- **Security:** ML-DSA-65 (FIPS 204) signatures through the official `@rougechain/sdk`, with signatures bound to one chain ID. The account key is encrypted on the device (AES-256-GCM, PBKDF2-SHA256 with 600k rounds). The app also has a 24-word recovery phrase and auto sign-out.
- **Themes:** Jade (default), Yin, Yang, Stone and Ocean, set under Security > Appearance.
- **Help:** plain-English tooltips and a 5-step first-run tour.
- **Harbor:** a preview of the business tier, with API keys, webhooks, team management and KYC/KYB onboarding. It's front-end only and still needs a backend.
- **Layouts:** iPhone-first, with a desktop layout at 1024px and wider (glass sidebar, two columns).

## Run it

```bash
npm install
npm run dev          # local dev server: landing page at /, app at /app/
npm run build        # production build -> dist/
npx vite build -c vite.single.config.ts   # one self-contained HTML file -> dist-single/app/index.html
```

The site has two pages: the marketing landing page (`index.html`, images in `public/landing/`) at `/`, and the app (`app/index.html`) at `/app/`. The web app manifest keeps `id: "/"` so installed copies stay the same app, and opens at `/app/`; an installed copy that still opens `/` is sent on to `/app/`.

"Take a tour with sample data" on the welcome screen runs demo mode, which makes no network calls.

## Networks

| Network | API |
|---|---|
| Mainnet | `https://api.rougechain.io/api` (chain `rougechain-mainnet-1`) |
| Testnet | `https://testnet.rougechain.io/api` |

## Status

- The UI is complete and runs fully in demo mode.
- Live balance and activity loading uses the public API.
- Real sends have **not yet been tested end to end against mainnet**. Don't use real funds until that test passes and the code has had a security audit.
- Banyan is self-custody software. Digital assets are not bank deposits and are not FDIC insured.

## Stack

Vite, React 19, TypeScript, plain CSS (theme variables), lucide-react, qrcode and `@rougechain/sdk`.
