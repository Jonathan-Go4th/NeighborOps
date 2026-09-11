# NeighborOps — Deployment Guide

This document covers everything needed to go from a clean checkout to a running
AWS development environment, and how to verify parity with the local MVP.

---

## Prerequisites

| Tool | Minimum version | Install |
|---|---|---|
| Node.js | 24 | https://nodejs.org |
| npm | 11 | bundled with Node 24 |
| AWS CLI v2 | 2.x | https://docs.aws.amazon.com/cli/latest/userguide/install-cliv2.html |
| AWS CDK CLI | 2.x | `npm install -g aws-cdk` |
| An AWS account | — | us-east-1 access required |

---

## 1. One-time account setup

### 1a. Configure AWS credentials

```bash
aws configure
# or, for SSO:
aws sso login --profile your-profile
```

Verify access:

```bash
aws sts get-caller-identity
```

### 1b. Note your account ID

```bash
aws sts get-caller-identity --query Account --output text
```

### 1c. Bootstrap CDK in us-east-1

CDK bootstrap only needs to run once per account/region pair.

```bash
npx cdk bootstrap aws://YOUR_ACCOUNT_ID/us-east-1
```

---

## 2. Environment variables

Copy `.env.example` to `.env` and fill in the required values:

```bash
cp .env.example .env
```

Required for deployment:

| Variable | Description |
|---|---|
| `CDK_DEFAULT_ACCOUNT` | Your 12-digit AWS account ID |
| `CDK_DEFAULT_REGION` | Must be `us-east-1` |
| `BUDGET_ALERT_EMAIL` | Email that receives cost alerts |
| `BUDGET_ALERT_USD` | Monthly spend threshold in USD (default: 20) |

Required for parity tests:

| Variable | Description |
|---|---|
| `NEIGHBOROPS_API_URL` | CloudFront or API Gateway URL after deploy |
| `NEIGHBOROPS_DEMO_PASSWORD` | Password used to seed demo accounts |

`.env` is gitignored and must never be committed.

---

## 3. Install dependencies

```bash
npm ci
```

---

## 4. Local development (no AWS credentials needed)

Start the local dev server with the Blocks sandbox:

```bash
npm run dev
```

Seed demo accounts and data on first run:

```bash
npm run setup:local
```

Demo logins (password set by `NEIGHBOROPS_DEMO_PASSWORD`, default: `NeighborOpsDemo2026!`):

| Username | Role |
|---|---|
| `priya.demo` | Resident (Kannada) |
| `ravi.demo` | Resident (Hindi) |
| `suresh.demo` | Worker / Plumber |
| `lakshmi.demo` | Worker / Housekeeping |
| `manager.demo` | AMC Manager |
| `reviewer.demo` | Association Reviewer |
| `guard.demo` | Security Guard |

To reset local data and re-seed from scratch:

```bash
npm run reset:local
```

---

## 5. Sandbox deployment (personal AWS environment)

A sandbox deployment creates a named, personal stack that can be torn down
without affecting shared environments.

```bash
# Deploy
npm run sandbox

# Tear down
npm run sandbox:destroy
```

The sandbox sets `BLOCKS_SANDBOX=true` in the Lambda environment, which enables
cross-domain cookie attributes for the frontend-on-localhost / API-on-AWS-Gateway
development pattern.

---

## 6. Development environment deployment

The development deployment uses production-grade settings (deletion protection,
one-month log retention). Run after local testing confirms the Stage 2 scenario.

```bash
# Generate the Blocks client (required once before build)
node --import tsx aws-blocks/scripts/generate-client.ts

# Build the frontend
npm run build

# Deploy to AWS
npm run deploy
```

The deploy script outputs the deployed application URL. Note it and set
`NEIGHBOROPS_API_URL` in your `.env`.

### GitHub Actions deploy (recommended)

Push your branch and trigger the manual deploy workflow from the GitHub Actions
tab → **Deploy to AWS** → **Run workflow** → select `development`.

Required repository secrets (Settings → Secrets and variables → Actions):

| Secret | Description |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | ARN of the IAM role with CDK deploy permissions (see §7) |
| `AWS_ACCOUNT_ID` | 12-digit account ID |
| `BUDGET_ALERT_EMAIL` | Cost alert email |
| `NEIGHBOROPS_API_URL` | Set after first deploy; used by parity tests |
| `NEIGHBOROPS_DEMO_PASSWORD` | Demo account password |

Optional repository variable:

| Variable | Default |
|---|---|
| `BUDGET_ALERT_USD` | `20` |

---

## 7. IAM role for GitHub Actions OIDC

Create a role that GitHub Actions can assume without storing long-lived credentials.

```bash
# Replace GITHUB_ORG and REPO_NAME with your values
aws iam create-role \
  --role-name NeighborOpsGitHubDeploy \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Principal": { "Federated": "arn:aws:iam::YOUR_ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com" },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringLike": { "token.actions.githubusercontent.com:sub": "repo:GITHUB_ORG/REPO_NAME:*" },
        "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" }
      }
    }]
  }'

# Attach the CDK deploy permissions (AdministratorAccess for the hackathon;
# tighten to a least-privilege policy before production use)
aws iam attach-role-policy \
  --role-name NeighborOpsGitHubDeploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

Set `AWS_DEPLOY_ROLE_ARN` to the ARN of the role you just created.

If your account does not yet have a GitHub OIDC provider:

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1
```

---

## 8. Seeding demo data in AWS

After deploying, seed the same demo accounts and data against the live stack:

```bash
NEIGHBOROPS_API_URL=https://your-deployed-url npm run setup:local
```

The setup script detects the target environment from the API URL.

---

## 9. Parity verification

Run the parity test suite against the deployed environment to confirm that
cloud behaviour matches the local MVP:

```bash
# Against a deployed environment
NEIGHBOROPS_API_URL=https://your-deployed-url \
NEIGHBOROPS_DEMO_PASSWORD=NeighborOpsDemo2026! \
npm run test:parity
```

The parity suite replays the Stage 2 acceptance scenarios:

- Kannada intake → structured request creation
- Provider routing and assignment
- Worker rejection → reassignment
- ₹4,000 approval pause and resume
- Evidence submission and resident confirmation
- Tenant isolation (cross-tenant read denied)
- Duplicate command idempotency

A passing parity run is the Task 3 acceptance gate.

---

## 10. Checking deployed resources

```bash
# List deployed stacks
npx cdk list

# Show stack outputs (includes API URL)
aws cloudformation describe-stacks \
  --stack-name YOUR_STACK_NAME \
  --region us-east-1 \
  --query 'Stacks[0].Outputs'

# Tail Lambda logs
aws logs tail /aws/lambda/YOUR_FUNCTION_NAME \
  --follow \
  --region us-east-1
```

---

## 11. Tear down

```bash
npm run destroy
```

This removes all CloudFormation resources. DynamoDB tables and S3 buckets in
the production preset retain deletion protection; remove it manually before
destroying if needed.

---

## 12. Bedrock model access

The Agent Block uses Amazon Bedrock for language understanding. Before deploying:

1. Open the [Bedrock console](https://console.aws.amazon.com/bedrock/home?region=us-east-1) in us-east-1.
2. Navigate to **Model access** → **Manage model access**.
3. Enable **Amazon Nova Pro** (default model used by the Agent Block).
4. Wait for access to be granted (usually immediate for Nova models).

To override the model, set `BEDROCK_MODEL_ID` in `.env` and add:

```typescript
blocksStack.handler.addEnvironment('BEDROCK_MODEL_ID', process.env.BEDROCK_MODEL_ID ?? '');
```

in `aws-blocks/index.cdk.ts`.

---

## 13. Cost controls

The CDK stack creates two budget alerts when `BUDGET_ALERT_EMAIL` is set:

- **80% of actual spend** — early warning.
- **100% of forecasted spend** — projected overage alert.

The default `BUDGET_ALERT_USD` is `$20/month`, which comfortably covers a
single development community at the estimated $7–20/month infrastructure cost.

Monitor actual spend in the [AWS Cost Explorer](https://console.aws.amazon.com/cost-management/home).
