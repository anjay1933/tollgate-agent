# Tollgate

A budget tollgate for AI agents that pay for APIs.

Agents with a funded wallet overspend in boring ways: retry loops, a price
change nobody noticed, one endpoint quietly costing 10x the others. Tollgate
checks every planned paid call against a budget policy **before** money moves,
and sells one small paid endpoint itself so the payment flow can be tested
end to end.

Built for the Kite × SERV Builder Rewards program (Dec 2026 – Feb 2027):
a SERV Graph workflow on OpenServ, paying through Kite Agent Passport / x402.

## Stack

- **Node.js ≥ 20**, zero runtime dependencies for the core
- **OpenServ** (`@openserv-labs/client`) — SERV Graph workflow definition in
  [`graph/workflow.js`](graph/workflow.js), provisioning in
  [`graph/provision.mjs`](graph/provision.mjs)
- **Kite Agent Passport / x402** — payment terms and `X-Payment` handling
  follow the Kite service-provider guide (docs.gokite.ai/passport/seller);
  spending-session limits mirror `kpass session create`

## How it works

```
cron trigger ──> budget-check ──> paid-call ──> report     (SERV Graph)
                      │               │
                      ▼               ▼
              POST /budget/check   Kite Passport x402 payment
              (policy engine)      (only for allowed calls)
```

The policy engine ([`src/policy.js`](src/policy.js)) enforces, per session:

- per-transaction cap (`--max-amount-per-tx`)
- total cap (`--max-total-amount`)
- endpoint allowlist
- session expiry (`--ttl`)

`policy.passportSessionCommand()` prints the exact `kpass session create`
command a human approves with their passkey to turn a local plan into a real
Kite Passport spending session. Tollgate never holds keys and never pays on
its own.

The seller endpoint ([`src/server.js`](src/server.js)) answers unpaid
requests with HTTP 402 + x402 terms (scheme `exact`, USDC on Base by
default), validates the `X-Payment` authorization shape, payee, amount, and
validity window, and delegates settlement to a facilitator when
`FACILITATOR_URL` is set. Without a facilitator it runs in clearly-labelled
demo mode (`settlement: "unsettled-demo"`) — no real money moves.

## Run it

```bash
npm test          # policy + x402 + graph tests (node:test)
npm run demo      # local budget plan, allow/deny ledger, kpass command
npm start         # seller API on :4021 (PORT, PAY_TO, PRICE_USD env)
```

```bash
curl localhost:4021/health
curl localhost:4021/api/insight            # 402 + payment terms
curl -X POST localhost:4021/budget/check \
  -H 'content-type: application/json' \
  -d '{"url":"https://api.example.com/research","amountUsd":0.4}'
curl localhost:4021/budget/summary
```

## Provision the SERV Graph

```bash
npm install @openserv-labs/client
node graph/provision.mjs
```

First run creates an OpenServ account from a locally generated wallet (no
email) and writes credentials to `.openserv.json` (gitignored — never commit
it). Provisioning registers a public agent identity, so it is a deliberate
manual step, not part of `npm start`.

## Roadmap

- **Dec 2026** — policy engine, x402 seller endpoint, SERV Graph definition,
  tests, demo. (this release)
- **Jan 2027** — live graph provisioned, price-change detection on paid
  endpoints, denial-reason analytics in the report task.
- **Feb 2027** — multi-session budgets per agent, facilitator settlement
  verified end to end, public dashboard of allowed/denied spend.

## License

MIT
