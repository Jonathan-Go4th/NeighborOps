# NeighborOps AWS Cloud Architecture

**Project:** NeighborOps — An Agentic Operations Layer for Communities and AMCs  
**Document purpose:** Technical architecture proposal for teammate discussion and hackathon implementation  
**Date:** 24 August 2026  
**Updated:** 31 August 2026  
**Status:** Proposed MVP architecture

## 1. Architecture Summary

NeighborOps should use a **serverless, event-driven AWS architecture** deployed primarily in the **Asia Pacific (Mumbai) region (`ap-south-1`)**.

The system is designed around one cost and reliability principle:

> Use AI only when language understanding, contextual reasoning or summarisation is required. Use deterministic software for permissions, policy enforcement, timers, assignments, approvals and workflow state changes.

This architecture supports the principal NeighborOps workflow:

1. Understand a resident's request in English, Kannada or Hindi.
2. Convert it into a structured operational request.
3. Check policies, permissions, approved AMC workers, society-contributed service providers and current workload.
4. Assign and monitor routine work.
5. Recover from unaccepted or failed handoffs.
6. Pause for human approval when money, safety or judgment is involved.
7. Collect completion evidence and resident confirmation.
8. Preserve an accountable audit trail.

The design is intentionally narrower than a complete society ERP. NeighborOps acts as a system of action alongside an existing society platform, WhatsApp, an AMC roster or a controlled prototype connector.

## 2. Design Goals

### Functional goals

- Support residents, workers, guards, AMC managers and association volunteers.
- Coordinate requests across multiple communities and a pooled AMC workforce.
- Support multilingual, two-way operational communication.
- Allow routine, reversible actions within explicit boundaries.
- Escalate financial, dangerous, sensitive and policy-related decisions.
- Continue monitoring a request until it reaches a recorded outcome.
- Integrate with existing platforms rather than replace them.

### Non-functional goals

- Low idle cost and pay-per-use scaling.
- Tenant isolation between communities and AMCs.
- Idempotent operations that do not create duplicate assignments or passes.
- Durable workflows that can wait for hours or days.
- Traceable agent reasoning, tool requests and application decisions.
- Manual fallback when the model, connector or notification channel is unavailable.
- A simple infrastructure footprint that a small hackathon team can deploy and operate.

## 3. Recommended High-Level Architecture

```mermaid
flowchart TD
    A["Resident / committee / worker PWA and WhatsApp"] --> B["Amazon Cognito + API Gateway HTTP API"]
    B --> C["AWS Lambda: intake and Strands coordinator"]
    C --> D["Amazon Bedrock + Translate / Transcribe"]
    C --> E["Deterministic policy and command boundary"]
    E --> F["AWS Step Functions Standard workflow"]
    F --> G["DynamoDB: requests + approved providers / S3 evidence and audit"]
    F --> H["SQS notification queue and delivery Lambda"]
    H --> J["Meta WhatsApp Cloud API / in-app delivery"]
    J --> A
    K["Society-contributed provider submission"] --> L["Committee or AMC verification + consent"]
    L --> G
    I["EventBridge: weekly digest and scheduled work"] --> C
```

## 4. AWS Service Responsibilities

| Responsibility | Recommended AWS service | Why it fits |
| --- | --- | --- |
| Mobile-friendly application | React PWA on AWS Amplify Hosting | One responsive application can serve residents, workers, guards and managers without maintaining native apps initially. |
| Authentication | Amazon Cognito Lite | Provides managed sign-in and supports role-aware access without operating an identity server. |
| Public application API | Amazon API Gateway HTTP API | Lower-cost API option with JWT authorization, throttling and Lambda integration. |
| Agent runtime | Strands Agents SDK in AWS Lambda | Serverless, short-lived agent execution with no always-running agent server. |
| Foundation model | Amazon Bedrock — Kimi K2.5 | Strong multilingual reasoning, structured output and client-side tool calling with in-region availability in Mumbai. |
| Text translation | Amazon Translate | Predictable text translation with support for English, Hindi and Kannada. |
| Optional voice intake | Amazon S3 + Amazon Transcribe | Processes short resident voice notes after the text workflow is stable. |
| Durable operational workflow | AWS Step Functions Standard | Can wait for worker acceptance or human approval without keeping a server running. |
| Operational records | Amazon DynamoDB on-demand | Serverless, low-idle-cost storage with conditional writes for concurrency control. |
| Photos and audio | Amazon S3 | Stores evidence efficiently and supports direct uploads using pre-signed URLs. |
| Asynchronous notifications | Amazon SQS + Lambda | Separates workflow execution from delivery channels and supports retries and a dead-letter queue. |
| WhatsApp delivery | Official Meta WhatsApp Business Cloud API | Production-grade delivery to approved providers and residents using reviewed templates, webhooks and auditable delivery status. |
| Weekly digest | Amazon EventBridge Scheduler | Triggers weekly summaries without a continuously running scheduler. |
| Logs and alarms | Amazon CloudWatch | Centralised Lambda, workflow and application monitoring. |
| Infrastructure as code | AWS CDK | Repeatable development and demo deployments using one codebase. |

## 5. Why One Agent Is Recommended

The MVP should use **one Strands coordinator agent**, not separate resident, worker, security, maintenance and manager agents.

Multiple agents would increase:

- Model invocations and token cost.
- Latency.
- Prompt and tool duplication.
- Coordination failures.
- Difficulty reconstructing why an action occurred.
- Development time that does not improve the core demonstration.

The single coordinator can render different messages for different roles while sharing the same request context, policies and workflow state. The weekly digest may run as a scheduled invocation of the same agent code with a different task-specific prompt.

## 6. Agent and Application Responsibility Boundary

### The Strands agent may

- Detect language and understand the resident's intent.
- Extract category, location, urgency and expected outcome.
- Identify essential missing information.
- Read applicable community policies.
- Read eligible AMC workers and approved, society-contributed service providers with their current availability and workload.
- Propose an assignment or escalation.
- Translate or generate role-specific operational communication.
- Summarise recurring issues and unresolved commitments.
- Explain why a human decision is required.

### Deterministic application code must

- Authenticate the caller.
- Derive the tenant from verified membership, not from user-supplied input.
- Enforce roles and permissions.
- Check cost and authority thresholds.
- Check booking and worker conflicts.
- Prevent unverified, duplicate or non-consenting provider records from receiving job notifications.
- Prevent duplicate assignments and notifications.
- Validate gate-pass duration and issuer authority.
- Apply workflow state-transition rules.
- Record approvals, rejections and audit events.
- Execute retries, timeouts and dead-letter handling.

### Command boundary

The agent must not receive unrestricted database-write tools. Every mutating tool request passes through a policy-and-command Lambda.

```mermaid
flowchart LR
    A["Agent action proposal"] --> B["Schema validation"]
    B --> C["Identity and policy check"]
    C --> D{"Authorised?"}
    D -->|Yes| E["Idempotent state change"]
    D -->|No| F["Reject or request human approval"]
```

The model proposes an action. The application decides whether that proposal is legal in the current state.

## 7. Recommended Agent Tools

### Read-only tools

- `get_request(request_id)`
- `get_recent_request_events(request_id)`
- `get_community_policy(community_id, policy_type)`
- `find_eligible_workers(skill, community_id, time_window)`
- `find_approved_service_providers(skill, community_id, time_window)`
- `get_service_provider(provider_id)`
- `get_worker_workload(worker_id)`
- `find_related_incidents(location, category)`
- `get_authorised_approvers(community_id, approval_type)`
- `check_gate_pass_requirements(community_id, visitor_type)`

### Controlled mutating tools

- `propose_assignment(request_id, worker_id, idempotency_key)`
- `submit_provider_contribution(community_id, provider_details, idempotency_key)`
- `review_provider_contribution(provider_id, decision, idempotency_key)`
- `request_human_approval(request_id, amount, reason, idempotency_key)`
- `create_time_bound_gate_pass(request_id, pass_details, idempotency_key)`
- `record_worker_update(request_id, update, idempotency_key)`
- `record_completion_evidence(request_id, evidence_id, idempotency_key)`
- `escalate_request(request_id, reason, target_role, idempotency_key)`

The controlled tools call the command boundary; they do not write directly to DynamoDB.

### 7.1 Society-Contributed Service-Provider Directory

NeighborOps must not search public phone books, scrape the internet, inspect a resident's private contacts or invent provider details. An independent plumber or other local provider can enter the system only through a manual community contribution.

The contribution flow is:

1. A resident, association member or AMC representative submits the details of a provider they already know.
2. The system stores the record as **Pending Verification**, including who contributed it and when.
3. An authorised committee member or AMC representative checks the number, removes duplicates and confirms that the provider has agreed to receive work notifications over WhatsApp.
4. Only after verification and consent does the record become **Approved** and eligible for routing.
5. The provider may later be marked **Temporarily Unavailable**, **Inactive** or **Removed**, and must be able to opt out.

The directory therefore contains two clearly identified provider sources:

- **AMC workforce:** Staff or vendors entered and maintained by the contracted AMC.
- **Community-contributed providers:** Plumbers or other providers recommended manually by residents and approved by the society or AMC.

Suggested provider fields include `provider_id`, name, WhatsApp/mobile number, service categories, languages, service area, availability, source, contributed-by identity, verification status, consent status, completed-job count, resident feedback and optional emergency availability. A resident recommendation is not itself approval.

When a resident asks for a specific plumber, the workflow offers the request to that approved provider first for a short configurable priority period. Otherwise, the agent ranks only eligible records already stored in the tenant's approved directory. Ranking may use service category, community authorisation, availability, language, current workload and recorded reliability; it may not discover unknown providers externally.

## 8. Maintenance Request Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Submitted
    Submitted --> NeedsInfo: Essential details missing
    Submitted --> Validated: Structured request accepted
    NeedsInfo --> Validated: Resident supplies details
    Validated --> Offered: Approved worker or provider selected
    Offered --> Assigned: Provider accepts; atomic claim
    Offered --> Offered: Reminder or broader approved pool
    Offered --> Unfulfilled: No acceptance within four hours
    Unfulfilled --> Offered: Resident retries
    Unfulfilled --> Escalated: AMC or volunteer takes over
    Unfulfilled --> Expired: Resident notified; no provider found
    Assigned --> ApprovalPending: Expense or exception found
    Assigned --> InProgress: Routine work begins
    ApprovalPending --> InProgress: Approved
    ApprovalPending --> Escalated: Rejected or unresolved
    InProgress --> EvidenceSubmitted: Worker reports completion
    EvidenceSubmitted --> Resolved: Resident confirms
    EvidenceSubmitted --> Reopened: Resident disputes completion
    Reopened --> Offered
    Resolved --> [*]
    Expired --> [*]
    Escalated --> [*]
```

Every request must eventually reach one of five explicit outcomes:

1. Resolved and confirmed.
2. Rejected with a recorded reason.
3. Cancelled by an authorised person.
4. Escalated to a responsible human.
5. Expired with the resident notified and **No Provider Found** recorded as the reason.

An expired or unfulfilled request is not treated as resolved. Assignment confirms responsibility; closure occurs only after completion and the required resident verification.

## 9. Example End-to-End Workflow

The proposed hackathon demonstration uses one connected incident:

1. A resident submits a Kannada message or short voice note about a leaking pipe.
2. The system preserves the original content and obtains a transcript when needed.
3. Translation produces an English working version while preserving names, numbers, units and costs.
4. The Strands agent creates a typed `MaintenanceRequest` rather than free-form prose.
5. The policy service validates identity, community, category and request scope.
6. Step Functions checks the AMC's pooled roster and the society's approved, consented provider directory, then offers the task to an eligible Hindi-speaking plumber.
7. The worker receives a translated task card.
8. A Step Functions `Wait` state gives the worker a configured acceptance period.
9. If the worker does not accept, the workflow reminds and then reassigns without creating a duplicate job.
10. If the replacement is an external vendor, the system creates a verified, time-bound gate pass.
11. The vendor reports that a part replacement will cost ₹4,000.
12. The workflow pauses and sends an authorised person an approval request.
13. Following approval, the workflow resumes and keeps the resident updated in Kannada.
14. The worker uploads completion evidence directly to S3.
15. The resident confirms completion or disputes it.
16. A recurring pipe-failure pattern is included in the weekly association digest.

## 10. Suggested DynamoDB Design

Use one on-demand table for the MVP with tenant-aware partition keys and a small number of global secondary indexes.

### Example primary records

| Entity | Partition key | Sort key |
| --- | --- | --- |
| Community | `TENANT#<tenantId>` | `COMMUNITY#<communityId>` |
| Membership | `TENANT#<tenantId>` | `MEMBER#<userId>#COMMUNITY#<communityId>` |
| Worker | `TENANT#<tenantId>` | `WORKER#<workerId>` |
| Service provider | `TENANT#<tenantId>` | `PROVIDER#<providerId>` |
| Provider contribution event | `PROVIDER#<providerId>` | `EVENT#<timestamp>#<eventId>` |
| Request | `TENANT#<tenantId>` | `REQUEST#<requestId>` |
| Request event | `REQUEST#<requestId>` | `EVENT#<timestamp>#<eventId>` |
| Policy version | `TENANT#<tenantId>` | `POLICY#<type>#VERSION#<version>` |
| Gate pass | `TENANT#<tenantId>` | `PASS#<passId>` |
| Approval | `REQUEST#<requestId>` | `APPROVAL#<approvalId>` |

### Recommended indexes

- Requests by community and workflow status.
- Assignments by worker and active time window.
- Approved providers by community, service category and availability.
- Pending provider contributions by community and reviewer status.
- Requests by location and category for duplicate or recurring-incident detection.
- Approvals by authorised user and pending status.

Use DynamoDB conditional expressions and a `version` field for optimistic concurrency. Every command also carries an idempotency key.

## 11. S3 Evidence Design

Use separate logical prefixes for each tenant and request:

```text
evidence/<tenantId>/<communityId>/<requestId>/<evidenceId>
voice/<tenantId>/<communityId>/<requestId>/<audioId>
exports/<tenantId>/<year>/<month>/<exportId>
```

Recommended controls:

- Generate short-lived pre-signed upload and download URLs.
- Verify that the authenticated user belongs to the tenant and request before issuing a URL.
- Do not expose the bucket publicly.
- Restrict upload size and accepted content types.
- Apply lifecycle rules to delete temporary voice files and age older evidence into lower-cost storage.
- Store the S3 object identifier and checksum in the request event; do not place binary evidence in DynamoDB.

## 12. Authentication and Authorisation

### Cognito roles

- Resident
- Trusted household delegate
- Worker
- Security guard
- AMC manager
- Association volunteer
- Platform administrator

Cognito establishes identity, while community membership and fine-grained permissions remain in DynamoDB.

Important rules:

- Never trust a `tenantId`, `communityId` or role supplied in the request body.
- Resolve tenant membership from the authenticated user and server-side records.
- Require stronger authentication for managers and volunteers who approve expenses or policy exceptions.
- Scope trusted-delegate permissions explicitly; delegation must be revocable and time-bound.
- Store every approval with the approver identity, authority type, timestamp and request version.
- Residents may contribute provider details, but only authorised committee or AMC roles may approve a provider for automatic routing.
- Provider verification and WhatsApp consent are separate, auditable fields; neither may be inferred from a successful message delivery.

For cost control, use password or social sign-in and authenticator-app MFA where appropriate. SMS verification and MFA should be treated as a separately metered communication cost.

## 13. Translation and Voice Strategy

### Text-first MVP

Start with English, Kannada and Hindi text.

- Preserve the original message beside every translation.
- Use placeholders for resident names, unit numbers, measurements, costs and vehicle numbers so translation cannot modify them.
- Pre-translate standard notification templates.
- Send only user-generated free text to Amazon Translate.
- Maintain custom terminology for words such as tower, sump, borewell, gate pass and common local maintenance terms.
- Ask the recipient to confirm safety-sensitive instructions.

Amazon Translate currently lists both Hindi and Kannada as supported languages. Standard translation is priced at $15 per million characters, so template caching and translating only free text materially reduce cost.

### Optional voice enhancement

1. The client uploads a short voice note directly to S3.
2. An S3 event starts an asynchronous Transcribe job.
3. The transcript re-enters the normal text-intake pipeline.
4. The source audio is retained only for the configured privacy period.

Amazon Transcribe currently supports Hindi and Kannada. Voice should be added after the text workflow is stable because noisy recordings, code-switching and local terminology require separate testing.

## 14. Reliability Controls

- Use Step Functions retries only for transient errors and configure bounded exponential backoff.
- Place failed notification messages in an SQS dead-letter queue.
- Do not retry state-changing tools without the same idempotency key.
- Use DynamoDB conditional writes to prevent two workers from accepting the same job.
- Query only tenant-scoped providers whose verification and consent status are both active.
- Use a conditional write when a provider accepts so simultaneous WhatsApp responses cannot create duplicate assignments.
- Set a maximum number of agent tool iterations per invocation.
- Give each model call a bounded input context and output-token limit.
- Fail closed when permission, expenditure or safety checks cannot be completed.
- Provide a manager-visible exception queue for exhausted retries and unavailable connectors.
- Preserve a manual dispatch and closure path during service outages.
- Return a request ID immediately so the resident knows the request was recorded even while background processing continues.

## 15. Quality and Safety Controls

### Structured model output

The agent must return a validated schema such as:

```json
{
  "request_type": "MAINTENANCE",
  "category": "PLUMBING",
  "location": {
    "community_id": "community-01",
    "tower": "B",
    "floor": 3,
    "unit": null
  },
  "urgency": "NORMAL",
  "expected_outcome": "Inspect and stop the reported leak",
  "missing_fields": [],
  "requires_human_review": false,
  "review_reason": null
}
```

Invalid output is not executed. The system either retries once with a repair prompt or routes the request to the exception queue.

### Evaluation dataset

Maintain an anonymised test set covering:

- English, Kannada, Hindi and mixed-language messages.
- Misspellings and vague locations.
- Routine maintenance.
- Expense requests.
- Safety and emergency language.
- Resident disputes and sensitive complaints.
- Duplicate reports.
- Worker non-response.
- Invalid gate-pass instructions.

Track extraction accuracy, incorrect automation rate, escalation recall, tool-selection accuracy, translated-instruction corrections and disputed closures.

## 16. Observability and Audit

### Operational metrics

- Acknowledgement latency.
- Time to first assignment.
- Worker acceptance rate.
- Reassignment success rate.
- Requests resolved within SLA.
- Human interventions per request.
- Reopened-request rate.
- Agent invocations and tokens per request.
- Translated characters per tenant.
- Notification delivery failures.
- Requests waiting beyond their expected state duration.
- Provider offer, acceptance and opt-out rates.
- Pending provider contributions awaiting verification.

### Application audit events

Store append-only events for:

- Request creation and classification.
- Policy version consulted.
- Proposed and executed assignments.
- Provider contribution, verification, rejection, status change and consent withdrawal.
- Worker acceptance and rejection.
- Reminders and reassignment.
- Gate-pass creation, revocation, entry and expiry.
- Approval requested, approved or rejected.
- Evidence submitted.
- Resident confirmation, dispute and reopening.
- Escalation and manual override.

CloudWatch and CloudTrail do not replace this application-level audit trail.

## 17. Estimated Monthly AWS Cost

The following is a planning estimate for one community of approximately 300 homes and 600 agent-managed requests per month.

### Assumptions

- One or two model invocations per request.
- Approximately 4,000 input tokens and 700 output tokens per invocation.
- Translation is used only for non-English free-text content.
- Standard notification templates are cached in all three languages.
- Voice usage is initially limited.
- WhatsApp, SMS, telephony, domains, taxes and custom integrations are excluded.
- Production WhatsApp delivery uses the official Meta WhatsApp Business Cloud API; message charges remain a separately metered pass-through cost.

| Component | Estimated monthly cost |
| --- | ---: |
| Amazon Bedrock model inference | $3–7 |
| Amazon Translate | $2–5 |
| Lambda, API Gateway and Step Functions | $1–3 |
| DynamoDB, SQS and EventBridge | Less than $1–2 |
| S3, hosting and controlled CloudWatch logging | $1–3 |
| Cognito below 10,000 direct/social monthly active users | $0 base MAU charge |
| **Estimated text-first total** | **$7–20/month** |

Using an illustrative exchange rate of ₹96 per US dollar, this is approximately **₹670–₹1,920 per month**, before taxes and external messaging charges. Actual costs must be validated with the AWS Pricing Calculator and measured prototype usage.

### Model-cost example

Current Mumbai pricing for Kimi K2.5 is approximately:

- $0.72 per million input tokens.
- $3.60 per million output tokens.

One invocation with 4,000 input and 700 output tokens costs approximately:

```text
Input:  0.004 × $0.72 = $0.00288
Output: 0.0007 × $3.60 = $0.00252
Total:                  ≈ $0.00540
```

At 600 similar invocations, model inference would cost approximately $3.24. The model should not be invoked for deterministic reminders, state changes or template notifications.

## 18. Cost Controls

### Include from the beginning

- AWS Budgets alerts at low thresholds.
- Per-tenant counters for model tokens, translated characters, voice minutes and messages.
- Maximum prompt and output sizes.
- Maximum Strands tool iterations.
- Short CloudWatch retention in development.
- S3 lifecycle policies.
- DynamoDB on-demand capacity.
- Template caching for translated notifications.
- Weekly summaries produced as one batch rather than one summary call per request.
- A compact request summary rather than repeatedly sending the full event history to the model.

### Avoid in the MVP

- NAT Gateway.
- Always-running EC2, App Runner or Fargate services.
- Amazon EKS.
- Aurora or provisioned RDS.
- Redis or ElastiCache.
- OpenSearch and a vector database.
- Bedrock Knowledge Bases for a small policy corpus.
- Provisioned model throughput.
- Separate agent deployment for each stakeholder role.
- WebSockets until polling and normal notifications prove insufficient.
- Model calls for timers, reminders, approvals and status templates.

## 19. Pricing Implications

The proposed ₹2,999 Community plan is technically plausible only when its included usage is explicit.

A safer initial definition is:

- Up to 300 homes.
- Up to 600 agent-managed requests per month.
- A defined translated-character allowance.
- A small voice-minute allowance.
- Unlimited resident, worker and delegate accounts within the tenant.
- Web and in-app notifications included.
- WhatsApp, SMS and telephony passed through separately.
- Additional requests and translation billed as overages.

The AMC Operations plan must include a **pooled request allowance**, not only a limit on the number of communities. Without a usage limit, one high-volume AMC can eliminate the margin even when the infrastructure itself is efficient.

Cloud infrastructure is unlikely to be the largest long-term expense. Customer onboarding, roster cleanup, policy configuration, connector development and operational support may cost much more than AWS usage and should be priced separately where appropriate.

## 20. Deployment Phases

### Phase 1 — Hackathon MVP

- React PWA.
- Cognito authentication.
- API Gateway HTTP API.
- One Strands coordinator Lambda.
- Bedrock model invocation with typed output.
- DynamoDB request, worker, policy and event records.
- One maintenance Step Functions workflow.
- SQS notification queue with in-app delivery.
- English, Kannada and Hindi text.
- Mock AMC roster and mock external-system connector.
- Mock society-contributed provider directory with pending, approved and inactive records.
- Resident provider-contribution form and authorised verification action.
- One external-vendor gate-pass path.
- One approval callback.
- S3 completion evidence.

### Phase 2 — Controlled pilot

- Real AMC roster import.
- Amazon Translate with terminology controls.
- Short voice-note intake through Transcribe.
- Official Meta WhatsApp Business Cloud API connector with approved templates, delivery webhooks and provider opt-out handling.
- Real society-contributed provider verification and consent workflow.
- Weekly complaint and suggestion digest.
- Trusted-delegate permissions.
- Operational dashboards and per-tenant usage metering.
- Backup, recovery and manual-operating procedures.

### Phase 3 — Production expansion

- Real society-platform connectors.
- Customer-specific policies and approval chains.
- Multiple maintenance categories and vendor quotation workflows.
- Amenity coordination connected to gate access and housekeeping.
- Security review, penetration testing and privacy impact assessment.
- Stronger tenant administration and support tooling.
- Model-routing evaluation based on measured accuracy and cost.

### Scale only when measurements justify it

- Move the Strands runtime from Lambda to AgentCore Runtime or Fargate only if agent sessions exceed Lambda's execution model or require sustained streaming.
- Add AppSync or WebSockets only when real-time subscriptions provide measurable value.
- Add a vector store only when structured policy lookup is demonstrably insufficient.
- Add multi-region disaster recovery only after production recovery objectives are defined.

## 21. Recommended Team Decisions

Before implementation, the team should agree on:

1. The two maintenance categories demonstrated end to end.
2. Whether the first channel is the PWA, WhatsApp or both.
3. Which actor is allowed to assign a worker during the prototype.
4. The worker-acceptance timeout and reassignment policy.
5. The exact expenditure threshold requiring human approval.
6. What evidence is sufficient for each service category.
7. Whether resident confirmation is mandatory before closure.
8. The retention period for photos, voice notes and gate-pass records.
9. The included usage limits for Community and AMC pricing.
10. The real AMC or association that can validate request patterns and policies.
11. Which committee or AMC role verifies resident-contributed provider records.
12. The provider consent, removal, duplicate-detection and feedback rules.

## 22. Recommended MVP Decision

For the hackathon, implement:

> **A single Strands coordinator running in Lambda, using a Bedrock model for language and reasoning, a deterministic command boundary for authority, Step Functions Standard for durable coordination, DynamoDB for operational state and S3 for evidence.**

This design provides the best current balance of:

- Product quality.
- Low idle cost.
- Fast implementation.
- Explicit bounded autonomy.
- Reliable failure recovery.
- Measurable auditability.
- A credible path from hackathon demonstration to an AMC pilot.

## 23. References

- [Strands Agents — Deploying to AWS Lambda](https://strandsagents.com/docs/user-guide/deploy/deploy_to_aws_lambda/)
- [AWS Prescriptive Guidance — Strands Agents](https://docs.aws.amazon.com/prescriptive-guidance/latest/agentic-ai-frameworks/strands-agents.html)
- [Amazon Bedrock — Kimi K2.5 model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-moonshot-ai-kimi-k2-5.html)
- [Amazon Bedrock pricing](https://aws.amazon.com/bedrock/pricing/)
- [AWS Step Functions pricing](https://aws.amazon.com/step-functions/pricing/)
- [Amazon Translate supported languages](https://docs.aws.amazon.com/translate/latest/dg/what-is-languages.html)
- [Amazon Translate pricing](https://aws.amazon.com/translate/pricing/)
- [Amazon Transcribe supported languages](https://docs.aws.amazon.com/transcribe/latest/dg/supported-languages.html)
- [Amazon Transcribe pricing](https://aws.amazon.com/transcribe/pricing/)
- [Amazon Cognito pricing](https://aws.amazon.com/cognito/pricing/)
- [Amazon API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)
- [Amazon EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/)
- [Meta WhatsApp Business Platform pricing](https://developers.facebook.com/docs/whatsapp/pricing/)
- [Meta WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/)
