# NeighborOps Requirements

## Purpose

NeighborOps is a multilingual, bounded-autonomy operations layer for apartment communities and AMC agencies. It coordinates maintenance work, gate access and community follow-up while keeping financial, safety, sensitive and policy decisions under human control.

## Scope

The initial end-to-end workflow covers plumbing and common-area housekeeping. The application must support residents, trusted delegates, workers, AMC managers, association reviewers and security guards.

## Functional requirements

### FR-1 Request intake and classification

- A resident can submit a free-form text request.
- The system classifies maintenance, complaint, suggestion, gate-pass and amenity requests.
- The original message is preserved.
- Missing essential information is requested before dispatch.
- Every request receives a unique request ID and explicit outcome.

### FR-2 Maintenance coordination

- The system can validate, offer, assign, monitor and close a maintenance request.
- Workers can accept, reject, update and complete assigned work.
- The system sends reminders and can reassign unattended work according to policy.
- Completion requires evidence and resident confirmation where configured.
- A disputed completion reopens or escalates the request.

### FR-3 Provider directory

- Residents, committee members or AMC representatives may manually contribute known providers.
- Contributions start as `Pending Verification`.
- Only authorized reviewers can approve, reject, deactivate or remove a provider.
- Automated routing may use only approved, active and consenting providers.
- The system must never search public phone books, scrape the internet or inspect private contacts.

### FR-4 Bounded autonomy

- The agent may understand language, consult policy and propose actions.
- Deterministic application code enforces roles, tenant membership, state transitions, conflicts, cost limits and idempotency.
- The agent cannot write directly to operational storage.
- Financial, dangerous, sensitive, unusual or policy-exception actions require human approval.

### FR-5 Multilingual communication

- Initial languages are English, Kannada and Hindi.
- Original text and translated text are stored separately.
- Names, unit numbers, tower names, costs, measurements and vehicle numbers must be preserved.
- Ambiguous safety-related translations require confirmation or escalation.

### FR-6 Gate passes

- Authorized residents or delegates can create time-bound visitor, delivery, cab or service-provider passes.
- Passes include purpose, unit, vehicle or identifying information, validity and issuer.
- Guards can verify, reject or record entry and exit.
- Passes are revocable and expire automatically.

### FR-7 Community administration

- Complaints and suggestions can be grouped into a weekly digest.
- The digest includes themes, counts, affected areas, owner, status and recommended action.
- Sensitive submissions are visible only to authorized reviewers.
- Counts must not be presented as community consensus.

### FR-8 Audit and reliability

- Every important action creates an append-only audit event.
- Commands carry idempotency keys.
- Concurrent worker acceptance cannot create duplicate assignments.
- Failed notifications are retried and eventually placed in a dead-letter path.
- Manual fallback remains available during agent or channel failure.

## Non-functional requirements

- Tenant data must be isolated.
- API inputs and model outputs must be schema validated.
- The system must be testable locally without AWS credentials.
- Local and deployed AWS behaviour must use the same domain contracts.
- Costs must be bounded through token, translation, storage and notification limits.
- The initial UI must be mobile-friendly and usable by residents and workers.

## Explicit exclusions

- Full society ERP replacement
- Accounting, fee collection or unrestricted purchasing
- Autonomous disciplinary or emergency decisions
- Public provider discovery
- Facial recognition or automatic gate control
- Multiple specialized agents in the initial release

## Success criteria

The product can demonstrate: Kannada intake, structured triage, approved-provider routing, failed-handoff recovery, human expense approval, gate-pass coordination, evidence-based closure, audit history and a weekly recurring-issue digest.

