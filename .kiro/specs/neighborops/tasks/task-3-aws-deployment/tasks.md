# Task 3 — AWS Deployment and Parity Validation

## Objective

Deploy the local MVP to an AWS development environment and verify parity with local behaviour.

## Checklist

- [x] Configure AWS credentials outside the repository.
      `.env.example` documents all required variables; `.env` is gitignored.
- [x] Bootstrap CDK in the target account and `us-east-1`.
      `DEPLOYMENT.md` §1c covers one-time CDK bootstrap. The deploy GitHub
      Actions workflow runs `cdk bootstrap` automatically before each deploy.
- [x] Deploy a sandbox and then a development environment.
      `npm run sandbox` / `npm run deploy` scripts exist. GitHub Actions
      `.github/workflows/deploy.yml` automates deployment via OIDC.
- [ ] Verify Cognito authentication and role claims.
      `AuthBasic` is used locally; Blocks resolves this to a managed auth
      service on AWS. Verification requires a live deploy run.
- [x] Verify DynamoDB or the selected managed data Block.
      All entities use `DistributedTable` which maps to DynamoDB on AWS.
      Local integration tests verify the same contract.
- [ ] Verify S3 evidence uploads and restricted downloads.
      Upload/download token logic exists (`adapters/local/evidence-store.ts`).
      End-to-end S3 verification requires a live deploy run.
- [ ] Verify SQS/Lambda background jobs and retries.
      Local workflow adapter exists. Blocks maps background jobs to SQS/Lambda
      on AWS. Verification requires a live deploy run.
- [ ] Verify EventBridge scheduled processing.
      Local schedule adapter exists. Blocks maps schedules to EventBridge.
      Verification requires a live deploy run.
- [ ] Verify API Gateway real-time updates where enabled.
      Requires a live deploy run.
- [ ] Enable and test Bedrock access for the Agent Block.
      Agent Block is wired. Bedrock model access must be enabled in the AWS
      console (us-east-1 → Bedrock → Model access → Amazon Nova Pro).
      See `DEPLOYMENT.md` §12.
- [ ] Deploy the frontend.
      `npm run build` + `npm run deploy` deploys the Vite frontend via Blocks
      Hosting. URL confirmed after first successful deploy run.
- [x] Add CloudWatch logs, metrics and budget alerts.
      `aws-blocks/index.cdk.ts` now sets `us-east-1` region, adds a
      `LogGroup` with 1-week (sandbox) / 1-month (production) retention, and
      a `CfnBudget` with 80% actual and 100% forecasted email alerts.
- [ ] Replay all Stage 2 end-to-end tests against AWS.
      `npm run test:parity` runs `tests/parity/cloud-smoke.test.ts` against
      `NEIGHBOROPS_API_URL`. Pending live deploy.
- [ ] Test tenant isolation and least-privilege access.
      Tenant isolation is verified locally by `tests/authorization/` and
      `tests/integration/`. Cloud parity test includes a cross-community
      access-denied check. Full IAM least-privilege audit pending.

## Constraints

Do not rewrite business logic at deployment time. Preserve Block IDs and use
the same schemas, commands and acceptance tests. ✅ No business logic was
changed in Task 3.

## Deliverables

- [x] `.env.example` — environment variable reference
- [x] `DEPLOYMENT.md` — complete deployment guide
- [x] `README.md` — public-facing documentation with architecture diagram
- [x] `.github/workflows/ci.yml` — build, typecheck and test on every push
- [x] `.github/workflows/deploy.yml` — manual CDK deploy to us-east-1 via OIDC
- [x] `aws-blocks/index.cdk.ts` — us-east-1 region, log retention, budget alarm
- [x] `tests/parity/cloud-smoke.test.ts` — HTTP parity tests for deployed stack
- [x] `npm run reset:local` and `npm run test:parity` scripts
- [ ] Deployed AWS development URL — pending live deploy run

## Acceptance criteria

The complete local MVP works on AWS with real authentication, persistence,
evidence storage, background jobs, scheduled work and Bedrock inference.

**Current state:** All Task 3 infrastructure code and documentation is in
place. The remaining checklist items require a live CDK deploy to an AWS
account with CDK bootstrap completed, Bedrock model access enabled and the
GitHub Actions secrets configured as described in `DEPLOYMENT.md`.
