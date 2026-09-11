# NeighborOps — Good Neighbor Agents

**Track:** Good Neighbor Agents — AWS Agents for Humans Hackathon  
**License:** Apache-2.0

> A multilingual, bounded-autonomy operations layer for apartment communities
> and AMC agencies. It coordinates resident requests across workers, approved
> providers, security personnel, AMC managers and association reviewers —
> keeping financial, safety and policy decisions under human control.

---

## The problem

Large apartment communities run on one over-loaded coordinator. When a resident
reports a leaking pipe in Kannada, someone must understand it, find a free
plumber, follow up if they don't respond, arrange gate access for an external
vendor, pause for an expense approval, collect completion evidence and confirm
resolution — all without dropping the thread. When the coordinator is
unavailable or managing a dozen communities, requests disappear silently.

NeighborOps handles the routine coordination autonomously and surfaces humans
only when authority or judgment is required.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│  EVENT OR SCHEDULE (EventBridge timer / resident HTTP request)        │
└─────────────────────────────┬────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│  API GATEWAY  →  LAMBDA (Blocks handler)                             │
│                                                                       │
│  ┌───────────────────────────────────────────────────────────────┐   │
│  │  Strands coordinator agent                                     │   │
│  │  • Detects language, classifies intent (Kannada / Hindi / En) │   │
│  │  • Reads policy, eligible providers, current workload         │   │
│  │  • Proposes typed action with confidence and review flag      │   │
│  └───────────────────────┬───────────────────────────────────────┘   │
│                           │ proposal                                  │
│  ┌────────────────────────▼──────────────────────────────────────┐   │
│  │  Deterministic command boundary                                │   │
│  │  • Verifies identity, tenant, role, state, conflicts          │   │
│  │  • Enforces ₹4,000 approval threshold                         │   │
│  │  • Writes to DynamoDB only through idempotent commands        │   │
│  └───────────────────────┬───────────────────────────────────────┘   │
└──────────────────────────┼──────────────────────────────────────────┘
                           │
           ┌───────────────┴────────────────┐
           ▼                                ▼
┌──────────────────┐            ┌──────────────────────┐
│  HUMAN APPROVAL  │            │  DURABLE WORKFLOW     │
│  Manager inbox   │            │  Assignment timeout   │
│  (₹4,000 gate)   │            │  Reminder / reassign  │
│  Approve/Reject  │            │  Evidence + confirm   │
└────────┬─────────┘            └──────────┬───────────┘
         │  resume                          │
         └──────────────┬───────────────────┘
                        ▼
           ┌────────────────────────┐
           │  PERSISTENT RECORDS    │
           │  DynamoDB requests     │
           │  S3 evidence           │
           │  Append-only audit log │
           │  CloudWatch metrics    │
           └────────────────────────┘
```

The four elements a judge needs to find:

1. **Event or schedule** — EventBridge triggers unattended reminder, reassignment,
   expiry and weekly digest processing. HTTP requests from the PWA start
   resident and worker flows.
2. **Strands coordinator and controlled tools** — The coordinator agent
   (`src/agent/coordinator.ts`) uses read-only and controlled tools. Every
   mutation passes through the deterministic command boundary in
   `src/application/`.
3. **Human approval path and resumed workflow** — A ₹4,000 (configurable)
   expense pauses the workflow and creates a pending approval. The manager
   approves or rejects through the exception inbox. The workflow resumes
   immediately after the decision.
4. **Persistent records, audit events and observability** — Every state change
   writes an append-only audit event to DynamoDB. CloudWatch receives Lambda
   metrics. A weekly digest aggregates recurring issues for association review.

---

## What NeighborOps deliberately will not do

- Search public phone books, scrape the internet or inspect private contacts
  for provider details.
- Route work to a provider who has not been manually verified and has not given
  WhatsApp consent.
- Approve expenses, waive policies or discipline residents autonomously.
- Present itself as an emergency service.
- Bypass a courier OTP or security verification.
- Replace an existing society ERP, accounting system or full AMC platform.

---

## Local quickstart

### Prerequisites

- Node.js 24+
- npm 11+

### 1. Clone and install

```bash
git clone https://github.com/Jonathan-Go4th/NeighborOps.git
cd NeighborOps
npm ci
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env if you want to change the demo password (optional for local use)
```

### 3. Seed demo data and start the server

```bash
# First run only — creates demo accounts and seed data
npm run setup:local

# Start the local dev server (API on :3001, Vite frontend on :3100)
npm run dev
```

Open http://localhost:3001 in your browser.

### 4. Demo logins

All accounts use the password from `NEIGHBOROPS_DEMO_PASSWORD`
(default: `NeighborOpsDemo2026!`).

| Username | Role | Community |
|---|---|---|
| `priya.demo` | Resident (Kannada) | Maple Heights |
| `ravi.demo` | Resident (Hindi) | Cedar Grove |
| `suresh.demo` | Worker — Plumber | Maple Heights |
| `lakshmi.demo` | Worker — Housekeeping | Maple Heights |
| `manager.demo` | AMC Manager | Both |
| `reviewer.demo` | Association Reviewer | Maple Heights |
| `guard.demo` | Security Guard | Maple Heights |

### 5. Reset local data

```bash
npm run reset:local
```

---

## Pipe-leak demo (one-command path)

The connected demo scenario shows the full loop end-to-end. Run the
integration test suite to replay it programmatically:

```bash
npm test
```

Or walk through it manually using the UI:

1. Sign in as `priya.demo` → submit a Kannada maintenance request
   ("ನೀರು ಸೋರುತ್ತಿದೆ — Tower B ಲಿಫ್ಟ್ ಲಾಬಿ ಬಳಿ").
2. Sign in as `manager.demo` → validate and auto-route the request.
3. Sign in as `suresh.demo` → accept the assignment, begin work, request
   ₹4,000 approval.
4. Sign in as `manager.demo` → approve the expense in the exception inbox.
5. Sign in as `suresh.demo` → submit evidence.
6. Sign in as `priya.demo` → confirm resolution.
7. Sign in as `manager.demo` → generate the weekly digest and view the audit log.

---

## Running tests

```bash
# Unit + integration tests (no AWS credentials required)
npm test

# Cloud parity tests (requires a deployed environment)
NEIGHBOROPS_API_URL=https://your-deployed-url \
NEIGHBOROPS_DEMO_PASSWORD=NeighborOpsDemo2026! \
npm run test:parity

# UI smoke tests (requires the dev server to be running)
npm run test:smoke
```

---

## AWS deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete guide.

Quick summary:

```bash
# 1. Set credentials and environment
cp .env.example .env
# fill CDK_DEFAULT_ACCOUNT, BUDGET_ALERT_EMAIL

# 2. Bootstrap CDK (once per account/region)
npx cdk bootstrap aws://YOUR_ACCOUNT_ID/us-east-1

# 3. Deploy
npm run deploy

# 4. Verify parity
NEIGHBOROPS_API_URL=https://deployed-url npm run test:parity
```

The deploy workflow in `.github/workflows/deploy.yml` automates this via
GitHub Actions with OIDC — no long-lived credentials stored in the repository.

---

## Feature status

| Feature | Status |
|---|---|
| Resident request submission | ✅ Implemented |
| Kannada and Hindi intake with protected-value preservation | ✅ Implemented |
| Provider directory with verification and consent states | ✅ Implemented |
| Worker / provider assignment and acceptance | ✅ Implemented |
| Reminder, reassignment and unfulfilled outcomes | ✅ Implemented |
| ₹4,000 expense approval pause and resume | ✅ Implemented |
| Gate-pass creation and guard verification | ✅ Implemented |
| Completion evidence and resident confirmation | ✅ Implemented |
| Append-only audit trail | ✅ Implemented |
| Weekly digest with recurring-issue aggregation | ✅ Implemented |
| Strands coordinator agent with read-only and controlled tools | ✅ Implemented |
| AWS deployment (CDK + Blocks) to us-east-1 | ✅ Implemented |
| CloudWatch log retention and budget alerts | ✅ Implemented |
| GitHub Actions CI and deploy workflows | ✅ Implemented |
| Real Amazon Bedrock inference | ✅ Via Agent Block (enabled on deploy) |
| Amazon Translate (real) | 🔲 Planned — Task 4 |
| WhatsApp delivery (Meta Cloud API) | 🔲 Planned — Task 4 |
| Voice intake (Amazon Transcribe) | 🔲 Optional — Task 4 |

---

## Repository structure

```
aws-blocks/          Blocks CDK stack, Lambda handler entry, deploy scripts
src/
  domain/            Schemas, state machine, authorization — no external deps
  application/       Use cases and command boundary — all mutations live here
  adapters/          Blocks tables, local workflow, mock language and notifications
  agent/             Strands coordinator — proposes actions, never writes storage
  ui/                React PWA (resident, worker, manager, guard views)
tests/
  domain/            Unit tests for state transitions, schemas, routing, digests
  authorization/     Cross-tenant and role-violation tests
  integration/       Pipe-leak end-to-end scenario
  parity/            HTTP smoke tests for deployed AWS environment
.github/workflows/   CI (build + test) and deploy (CDK to us-east-1)
```

---

## Demo video

> Link will be added before submission.

---

## License

Apache-2.0 — see [LICENSE](./LICENSE).
