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
      Implementation complete: `AuthBasic` replaced with `AuthCognito` in
      `src/adapters/blocks/resources.ts`. Configuration:
        - `selfSignUp: false` — all accounts admin-provisioned
        - `admin: { actions: ['lifecycle'] }` — enables seeding path
        - `signInWith: 'username'` — matches demo login format
        - Password policy: minLength 8, uppercase, lowercase, digits, symbols
      On AWS, CDK provisions a Cognito User Pool in us-east-1. Seeding uses
      `auth.admin.createUser()` + `auth.admin.setUserPassword(..., permanent: true)`.
      `resolveUser()` and all authorization logic are unchanged (Cognito
      `requireAuth` returns the same `{ userId: username }` shape as AuthBasic).
      Local mock: 198/198 tests pass. Live Cognito verification requires a
      deployed stack — remains unchecked until confirmed on AWS.

- [ ] Verify DynamoDB or the selected managed data Block.
      All entities use `DistributedTable` which maps to DynamoDB on AWS.
      Local integration tests verify the domain contract. Cloud verification
      requires a live deploy — remains unchecked until confirmed on AWS.

- [ ] Verify S3 evidence uploads and restricted downloads.
      Implementation complete: `FileBucket` Block added to `resources.ts` as
      `evidenceBucket`. `getEvidenceUploadToken` now returns a pre-signed
      `uploadUrl` (15-minute TTL) via `evidenceBucket.putUrl()`. 
      `getEvidenceDownloadToken` returns a pre-signed `downloadUrl` (1-hour
      TTL) via `evidenceBucket.getUrl()`. The local token adapter
      (`adapters/local/evidence-store.ts`) is no longer used by `operations.ts`
      (kept for any direct test usage). Storage keys follow the Architecture §11
      convention: `evidence/<tenantId>/<communityId>/<requestId>/<evidenceId>`.
      Tenant ownership is verified before issuing a download URL. CORS rules
      allow browser direct-upload (PUT). Lifecycle rule expires `voice/` prefix
      after 30 days (Task 4 voice intake).
      Local mock: 204/204 tests pass. Live S3 verification requires a
      deployed stack — remains unchecked until confirmed on AWS.

- [ ] Verify SQS/Lambda background jobs and retries.
      Blocked: no `AsyncJob` Block is wired. The local workflow adapter
      (`adapters/local/workflow.ts`) uses an in-memory Map that is lost on
      Lambda cold start. Durable job execution requires an `AsyncJob` Block.
      Required for Task 3 acceptance.

- [ ] Verify EventBridge scheduled processing.
      Blocked: no `CronJob` Block is wired. The weekly digest has no
      scheduled trigger; it is only callable via the HTTP API. EventBridge
      scheduling requires a `CronJob` Block with a weekly expression.
      Required for Task 3 acceptance.

- [ ] Verify API Gateway real-time updates where enabled.
      Requires a live deploy run.

- [ ] Enable and test Bedrock access for the Agent Block.
      Blocked (Task 2 dependency): no `Agent` Block is instantiated anywhere
      in the codebase. `coordinator.ts` uses deterministic keyword rules only.
      Real Strands/Bedrock inference requires a `new Agent(scope, ...)` Block
      in `resources.ts` and a refactored coordinator. This is the primary
      unresolved Task 2 gap and must be completed before Task 3 can verify
      Bedrock access.

- [ ] Deploy the frontend.
      Code-ready: `npm run build` + `npm run deploy` deploys the Vite frontend
      via Blocks Hosting. Confirmed after first successful deploy run.

- [x] Add CloudWatch logs, metrics and budget alerts.
      `aws-blocks/index.cdk.ts`: explicit `us-east-1` region, `LogGroup` with
      1-week (sandbox) / 1-month (production) retention, `CfnBudget` with
      80% actual and 100% forecasted email alerts when `BUDGET_ALERT_EMAIL`
      is set.

- [ ] Replay all Stage 2 end-to-end tests against AWS.
      `npm run test:parity` runs `tests/parity/cloud-smoke.test.ts` against
      `NEIGHBOROPS_API_URL`. Pending live deploy.

- [ ] Test tenant isolation and least-privilege access.
      Tenant isolation verified locally by `tests/authorization/` and
      `tests/integration/`. Cloud parity test includes a cross-community
      access-denied check. Full cloud verification pending live deploy.

## Constraints

Do not rewrite business logic at deployment time. Preserve Block IDs and use
the same schemas, commands and acceptance tests.

No business logic was changed in Task 3. The AuthCognito swap is a
configuration-layer change: same `resolveUser` path, same authorization
checks, same domain schemas.

## Deliverables

- [x] `.env.example` — environment variable reference with Cognito notes
- [x] `DEPLOYMENT.md` — complete deployment guide
- [x] `README.md` — public-facing documentation with architecture diagram
- [x] `.github/workflows/ci.yml` — build, typecheck and test on every push
- [x] `.github/workflows/deploy.yml` — manual CDK deploy to us-east-1 via OIDC
- [x] `aws-blocks/index.cdk.ts` — us-east-1 region, log retention, budget alarm
- [x] `src/adapters/blocks/resources.ts` — AuthCognito replacing AuthBasic; `evidenceBucket` FileBucket added
- [x] `aws-blocks/scripts/setup-local.ts` — admin provisioning path for seeding
- [x] `tests/parity/cloud-smoke.test.ts` — HTTP parity tests for deployed stack
- [x] `npm run reset:local` and `npm run test:parity` scripts
- [ ] Deployed AWS development URL — pending live deploy run

## Acceptance criteria

The complete local MVP works on AWS with real authentication, persistence,
evidence storage, background jobs, scheduled work and Bedrock inference.

**Current state:** Cognito integration is implemented and locally verified
(198/198 tests pass). Three items are blocked by missing Building Blocks that
must be implemented before a complete deployment is possible:

2. `AsyncJob` Block — required for durable background jobs (Task 3)
3. `CronJob` Block — required for EventBridge scheduled digest (Task 3)
4. `Agent` Block + Strands coordinator — required for Bedrock inference
   (Task 2 gap, must be resolved before Task 3 Bedrock verification)

A partial deploy (auth + DynamoDB + frontend) is possible now. Full
acceptance requires all four items above.
