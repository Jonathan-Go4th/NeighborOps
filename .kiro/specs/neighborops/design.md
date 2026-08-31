# NeighborOps Design

## Architecture principles

1. Use deterministic software for authority, policy, timers, state and persistence.
2. Use the agent for language understanding, contextual reasoning and summarization.
3. Keep the agent behind a command boundary.
4. Build locally first, then deploy the same Blocks application to AWS.
5. Keep external integrations behind adapters so mocks and real connectors share contracts.

## Repository layout

```text
.kiro/specs/neighborops/
  requirements.md
  design.md
  tasks/
    task-1-foundation/
    task-2-local-mvp/
    task-3-aws-deployment/
    task-4-aws-release/

aws-blocks/index.ts          # thin Blocks/IFC layer
src/domain/                  # entities, schemas and state transitions
src/application/             # use cases and command boundary
src/adapters/                # local, Blocks and AWS integrations
src/agent/                   # Strands/AWS Blocks agent tools and prompts
src/ui/                      # resident, worker and reviewer views
tests/                       # unit, integration and end-to-end tests
```

## Core components

| Component | Responsibility |
|---|---|
| TypeScript domain layer | Schemas, state machine, policies and invariants |
| API layer | Authenticated, type-safe request and command methods |
| Command boundary | Validates and executes all mutations |
| Coordinator agent | Classifies, asks for missing data and proposes actions |
| Provider directory | Stores AMC and manually contributed providers |
| Workflow adapter | Local workflow first; Step Functions adapter later |
| Notification adapter | Mock/local delivery first; WhatsApp later |
| Evidence adapter | Local file storage first; S3 through Blocks later |
| Audit service | Append-only operational events |

## Request state machine

```text
Submitted → NeedsInfo → Validated → Offered → Assigned
Assigned → InProgress → EvidenceSubmitted → Resolved
Offered → Unfulfilled → Offered | Escalated | Expired
EvidenceSubmitted → Reopened → Offered
Any authorized state → Cancelled
```

The state machine is implemented in domain code and tested independently of the UI, agent and deployment environment.

## Agent boundary

Read-only tools may retrieve requests, policies, workers, workload and approved providers. Controlled tools may propose assignment, request approval, create a gate pass, record updates or escalate. Each controlled tool calls application code that validates identity, tenant, current state, authority and idempotency.

## Blocks strategy

Use AWS Blocks locally for authentication, structured data, file storage, background jobs, schedules, real-time updates and the Agent Block. During AWS deployment, these resolve to managed AWS services. Services not covered by a first-party Block, such as Step Functions or external WhatsApp integration, use an adapter and the CDK escape hatch or a custom Block.

## Data and security

- All records include tenant and community ownership.
- Client-supplied tenant or role values are never trusted.
- Provider verification and provider consent are separate fields.
- Evidence uses short-lived upload/download authorization.
- Sensitive complaint data is excluded from general digests.
- Approval records contain approver, authority, timestamp and request version.

## Testing strategy

- Domain tests: state transitions, policy and idempotency.
- Agent contract tests: structured output and tool authorization.
- Integration tests: local Blocks, storage and background jobs.
- End-to-end tests: the connected pipe-leak scenario.
- Cloud parity tests: replay the same scenarios after AWS deployment.
- Safety tests: unauthorized access, expense bypass, unsafe translation and provider discovery attempts.

