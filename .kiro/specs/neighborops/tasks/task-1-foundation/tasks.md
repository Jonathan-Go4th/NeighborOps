# Task 1 — Local Foundation and Deterministic Core

## Objective

Create the local TypeScript project and reliable operational core before adding agent reasoning.

## Checklist

- [ ] Scaffold the AWS Blocks TypeScript application and React PWA.
- [ ] Add `.kiro/specs/neighborops` files and repository scripts.
- [ ] Define Zod schemas for users, communities, workers, providers, requests, assignments, approvals, passes, evidence and audit events.
- [ ] Implement the request state machine.
- [ ] Implement local authentication and role-aware authorization.
- [ ] Implement tenant and community isolation.
- [ ] Add structured data Blocks and type-safe APIs.
- [ ] Add optimistic concurrency and idempotency handling.
- [ ] Add manual provider contribution and reviewer verification.
- [ ] Seed plumbing, housekeeping, residents, workers and providers.
- [ ] Write domain and authorization tests.

## Constraints

Provider records must be manually contributed or supplied by the AMC. No external discovery or phone-book search is allowed.

## Deliverables

- Running local application
- Domain schemas and state machine
- Provider directory lifecycle
- Seed data
- Passing unit and domain tests

## Acceptance criteria

- A resident can create a request.
- A reviewer can approve or reject a provider contribution.
- Unauthorized writes and cross-tenant reads fail.
- Duplicate commands are safely ignored.
- The core remains functional without an LLM.

