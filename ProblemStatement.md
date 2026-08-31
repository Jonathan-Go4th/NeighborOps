# NeighborOps: Problem Statement

**Track:** Good Neighbor Agents — Agents for Humans Hackathon  
**Status:** Working draft for team discussion  
**Date:** 24 August 2026
**Updated:** 31 August 2026

## 1. Working Title

**NeighborOps — An Agentic Operations Layer for Communities and AMCs**

**Tagline:** From resident request to accountable outcome—even across workers, vendors, gates and existing society software.

## 2. Problem Statement

Large apartment communities depend on residents, maintenance agencies, security teams, service workers and volunteer associations to coordinate everyday operations. Although many communities employ an Annual Maintenance Contract (AMC) agency, the actual coordination often depends on one manager receiving calls and messages, understanding each request, identifying the right worker, following up, communicating status and escalating unresolved issues.

Existing society-management platforms already provide complaint tickets, multilingual intake, automatic routing, escalation, visitor pre-approval and amenity booking. The remaining gap is therefore not another collection of apartment-management screens. Operational work can still cross app notifications, WhatsApp messages, phone calls, shared AMC staff, external vendors, gate-security procedures and association approvals. Someone must continuously watch these handoffs and recover when they fail.

This creates a human bottleneck. When the manager is unavailable or overloaded:

- Residents do not receive timely acknowledgement or updates.
- Complaints and service requests are forgotten in calls or chat groups.
- Workers receive incomplete or delayed instructions.
- Residents repeatedly follow up to obtain basic services.
- Association volunteers must intervene during evenings or weekends.
- Recurring community problems are discussed informally without clear ownership.
- Knowledge and unresolved commitments are lost when committee members change.

The problem becomes harder when an AMC manages several communities and shares workers or vendors between them. Hiring more coordinators increases cost but does not guarantee consistent follow-up, accountability or multilingual accessibility.

The community does not need another chatbot or a smaller version of an existing society-management platform. It needs an operations agent that can work across existing channels and systems, coordinate routine work from request to verified closure and respect strict limits on its authority.

## 3. Proposed Solution

NeighborOps is a multilingual, bounded-autonomy execution layer for neighborhood operations. It understands resident requests, applies association and AMC policies, coordinates authorized routine actions, tracks progress, communicates with the relevant people and escalates only situations requiring human judgment.

NeighborOps is intended to work alongside ADDA, MyGate, another society ERP, WhatsApp or an AMC's existing tools. It is a **system of action**, not a replacement system of record. Where an integration is unavailable, the prototype may use a controlled mock connector while preserving the same workflow and audit model.

The agent is intended to coordinate work, not replace workers, security personnel, AMC managers or elected association members.

Its operating principle is:

> **Routine and reversible actions may be automated. Financial, dangerous, sensitive or policy-related decisions remain with authorized humans.**

Every submitted request must eventually reach one of five explicit outcomes:

1. Resolved and confirmed
2. Rejected with a recorded reason
3. Cancelled by an authorized person
4. Escalated to a responsible human
5. Expired with the resident notified and **No Provider Found** recorded

Requests must never disappear silently.

## 4. Stakeholders

### Residents

Residents need a simple way to request services, receive reliable updates, pre-authorize visitors, submit suggestions and access common facilities without repeatedly contacting a manager.

### Trusted Household Delegates

An elderly resident or another resident requiring assistance may authorize a family member to perform limited actions remotely, such as arranging housekeeping or creating a visitor pass. Every delegated action must be permission-controlled, revocable and auditable.

### Maintenance and Housekeeping Workers

Workers need clear instructions in a language they understand, with the correct location, urgency and expected outcome. They should be able to accept tasks, report blockers and provide completion evidence without navigating a complex system.

### Community-Recommended Service Providers

Residents often already know reliable local plumbers, electricians or other providers. They should be able to contribute those contact details manually to the society's provider directory. A contribution remains pending until an authorised committee member or AMC representative verifies the details, removes duplicates and confirms that the provider has agreed to receive job notifications. The agent must never search a public phone book, scrape the internet, inspect private contact lists or invent provider details.

### Security Personnel

Security staff need verified, time-bound access instructions without repeatedly calling residents. They must retain the ability to reject mismatched or suspicious entries.

### AMC Managers

AMC agencies are the recommended initial customer. Their managers need the agent to coordinate shared workers across multiple communities, reduce repetitive reminders and status communication, and retain oversight of exceptional cases, staffing problems and vendor decisions.

### Association Volunteers

Volunteers need concise decision requests, weekly summaries, accountability records and visibility into unresolved issues without monitoring operations throughout the working week.

## 5. Product Scope

NeighborOps is organized around three operational domains and two cross-cutting capabilities. Maintenance execution is the product wedge; access and amenity functions are supporting tools used only when a service outcome requires them.

### 5.1 Service Operations — Primary Domain

Initial service categories:

- Housekeeping
- Plumbing
- Electrical maintenance
- Common-area incidents

For an eligible routine request, the agent should:

1. Understand the issue, location and requested outcome.
2. Ask only for essential missing information.
3. Determine whether it concerns a private unit or common area.
4. Identify an eligible person from the AMC roster or the society's approved provider directory using skill, shift or availability, current workload, location and community authorization.
5. Assign the task and provide an ETA.
6. Monitor worker acceptance and progress.
7. Remind or reassign unattended tasks according to policy.
8. Collect completion evidence.
9. Request resident confirmation when appropriate.
10. Close the request or escalate it.

For an AMC serving several communities, the agent should be able to use a pooled workforce roster while respecting site assignments, travel constraints and access permissions. It must never invent availability or double-book a worker.

Example:

> A resident reports water spilled near the Tower B lift. The agent classifies it as a common-area housekeeping issue, assigns an available worker, informs the resident, follows up if the task is not accepted, collects an after-service photo and requests confirmation before closure.

If the worker discovers a leaking pipe requiring a ₹4,000 replacement, the agent must stop and request approval from an authorized person.

#### Society-Contributed Provider Directory

The society directory supplements the AMC roster; it is not an externally searched marketplace. A resident, association member or AMC representative may add the details of a plumber they already know. The provider record follows this controlled lifecycle:

`Pending Verification → Approved → Temporarily Unavailable → Inactive/Removed`

Only an **Approved** provider with recorded WhatsApp consent may receive automated job offers. Each record should retain the provider's name, number, service categories, languages, service area, availability, contributor, verification status, consent status, completed-job count and feedback. Providers must be able to opt out, and the society must be able to correct or remove records.

When creating a request, a resident may either select a specific approved plumber or let the agent route it among eligible approved providers. A selected plumber may receive a short exclusive response period before the request is broadened. The agent only filters and ranks providers already present in the tenant's database; it does not discover unknown plumbers by itself.

The service ticket uses explicit states:

`Open → Offered → Accepted/Assigned → In Progress → Completed – Awaiting Verification → Resolved → Closed`

If nobody accepts within four hours, the request becomes **Unfulfilled** and the resident can continue waiting, retry, broaden the approved pool, cancel or escalate to the AMC/association. After 12 hours, it may become **Expired – No Provider Found** only after the resident is notified. It must not be marked resolved or silently closed. A plumber marking work complete does not close the ticket; the resident must confirm the outcome or dispute it.

### 5.2 Access Operations — Controlled Extension

Residents should be able to create pre-authorized, time-bound access passes for expected visitors, cabs, delivery personnel or service providers.

A gate pass may contain:

- Visitor or driver name, when available
- Phone number or verification code
- Vehicle number
- Unit being visited
- Purpose of visit
- Valid-from and expiry time
- One-time or multiple-entry status
- Issuing resident or trusted delegate
- Revocation status
- Entry and exit audit record

Pre-authorization removes the need for another resident approval call, but it does not eliminate security verification. A guard must still verify that the arriving person or vehicle matches the authorization.

The agent may authorize society gate entry or instruct security to hold a parcel at a designated parcel desk. It must not bypass, request or disclose a courier company's delivery OTP.

### 5.3 Community Administration — Controlled Extension

The system must distinguish among different submissions:

| Submission | Required outcome |
| --- | --- |
| Service request | Perform a specific operational task |
| Common-area incident | Resolve and monitor a shared problem |
| Complaint or grievance | Route for appropriate review and accountability |
| Suggestion | Record, group and present for community consideration |
| Amenity request | Check and reserve a shared resource under defined rules |

Complaints and suggestions may be grouped into a weekly association digest containing:

- Major themes and number of related submissions
- Areas or towers affected
- First reported date and current status
- Outstanding owner or responsible party
- Links to the underlying submissions
- Recommended next action
- Decisions required from the association
- Action items, owners and deadlines recorded after the meeting

The agent must not invent community consensus. Multiple similar suggestions should be reported as a count of submissions, not as proof that the entire community supports the proposal.

Sensitive complaints must be visible only to authorized reviewers and excluded from general community summaries.

### 5.4 Common-Area and Party-Hall Booking

For a routine eligible booking, the agent may:

1. Check availability and booking rules.
2. Detect conflicting reservations.
3. Explain charges, capacity and time restrictions.
4. Suggest alternative slots.
5. Reserve or temporarily hold an eligible slot.
6. Request payment or human approval where required.
7. Send usage and cleanup instructions.
8. Coordinate expected visitors, gate passes and housekeeping.

The value is not simply displaying a calendar. The agent should coordinate the complete resident objective.

Example:

> “Book the party hall for 25 people this Saturday from 5:00 PM to 9:00 PM.”

The agent checks availability, explains applicable rules and charges, holds the slot, collects the guest list, creates authorized visitor passes, schedules pre-event and post-event housekeeping and notifies security. Exceptions are escalated.

### 5.5 Multilingual Communication — Cross-Cutting Capability

Residents, guards and workers may not share a common language. The agent should allow each participant to communicate in a preferred language while preserving the operational meaning of the message.

Initial language targets for the prototype:

- English
- Kannada
- Hindi

The system should:

- Preserve the original message alongside its translation.
- Preserve names, unit numbers, tower names, costs and measurements exactly.
- Support text first, with voice input and read-aloud output as an enhancement.
- Translate worker updates back into the resident's selected language.
- Request confirmation for important instructions.
- Escalate ambiguous safety-related messages instead of guessing.
- Never allow translation to alter permissions, expenditure limits or policies.

## 6. Bounded-Autonomy Rules

| Domain | Agent may act automatically | Human intervention required |
| --- | --- | --- |
| Maintenance | Classify, assign, remind, reassign and collect evidence | Expenditure, hazards, unusual work and disputes |
| Gate access | Issue verified, revocable, time-limited passes | Identity mismatch, suspicious activity or unusual access |
| Translation | Translate routine operational communication | Ambiguous safety-critical instructions |
| Suggestions | Group, summarize and create agenda items | Adopt, reject or fund a suggestion |
| Complaints | Record, route, track and preserve evidence | Investigate conduct, discipline people or resolve disputes |
| Amenities | Check availability and reserve policy-compliant slots | Rule exceptions, waived charges, unusual refunds or policy overrides |

Emergency, security, harassment, legal and resident-dispute reports must be escalated immediately. The agent must never present itself as an emergency service.

## 7. What Makes This Agentic

NeighborOps does more than classify a message or create a ticket. It performs a controlled sequence of actions using tools and community state:

- Understands natural-language intent and ambiguity.
- Consults rosters, availability, policies and existing requests.
- Selects an authorized next action.
- Coordinates multiple people and services.
- Monitors deadlines and incomplete handoffs.
- Adapts through reminders, reassignment or escalation.
- Collects evidence and seeks confirmation.
- Maintains a traceable decision and action history.
- Surfaces humans only when judgment or authority is required.

Deterministic software, rather than the language model, must enforce identity, permissions, cost thresholds, booking conflicts, SLA timers and workflow state transitions.

## 8. Differentiation

Existing apartment platforms already provide many capabilities that initially appeared differentiating. ADDA's current public materials, for example, describe voice complaints in any language, auto-translation, automatic routing, configurable technicians and escalations, staff photo updates, expense approvals, visitor pre-authorization and amenity booking. NeighborOps must not claim novelty merely for adding AI to these features or compete by recreating their screens.

Its differentiation is an accountable execution layer that can coordinate multi-step resident intentions across operational domains, communities, communication channels and organizations.

| Existing society-management platform | NeighborOps product direction |
| --- | --- |
| Broad ERP and resident-management system | Narrow execution layer that works with the existing ERP |
| Routes tickets through configured teams and escalation rules | Monitors acceptance and actively attempts reminders, rescheduling and reassignment |
| Primarily organized around a community or township | Designed for an AMC's pooled workforce across multiple communities |
| Uses a configured staff or vendor roster | Adds a society-curated contribution path for trusted local providers, with human verification and provider consent |
| Multilingual complaint intake | Two-way, role-specific translation throughout the service workflow |
| Separate helpdesk, gate, amenity and governance modules | One resident goal orchestrated across workers, vendors, access and approvals |
| Dashboards for administrators to monitor | Exception-only inbox that asks humans only for authority or judgment |
| Pricing provided through a quotation process | Transparent, operations-only subscription with defined usage limits |

These are intended product differences, not assumptions about missing competitor features. They must be validated through competitor demonstrations and interviews with AMC managers, association volunteers, workers and residents.

For example, resolving one pipe leak may require multilingual intake, selection from a shared AMC roster, worker reassignment, external-vendor gate access, expenditure approval, completion evidence and resident confirmation. NeighborOps coordinates these connected tasks as one governed workflow.

## 9. Recommended Hackathon MVP

The MVP should demonstrate depth rather than attempt to replace a complete society-management platform.

### Must Have

1. End-to-end maintenance coordination for housekeeping, plumbing and common-area incidents
2. English–Kannada–Hindi text translation across resident and worker messages
3. A multi-community AMC roster plus a society-contributed provider directory with verification and consent states
4. Worker acceptance, reminder, reassignment and escalation
5. Completion evidence and resident confirmation
6. Role-based permissions and an action audit trail
7. One messaging-style resident channel and one controlled existing-system connector or mock connector

### Should Have

1. One secure, time-limited gate pass for an external maintenance vendor
2. Weekly complaint and suggestion digest with accountable action items
3. Trusted household delegate with narrowly scoped permissions

### Could Have

1. Party-hall booking connected to guest passes and housekeeping
2. Voice input and spoken translated instructions
3. Duplicate incident detection across multiple resident reports

### Not in the Initial MVP

- Full society accounting
- Maintenance-fee collection
- Automated purchasing or unrestricted payments
- Facial recognition or automatic physical gate control
- Autonomous disciplinary decisions
- Emergency-response replacement
- Complete replacement for existing AMC or society software

## 10. Proposed Demonstration: One Connected Workflow

The prototype should demonstrate one continuous incident rather than several disconnected feature screens:

1. A resident sends a Kannada voice or text message about a leaking pipe.
2. The agent creates a structured request and preserves the original message.
3. It checks the AMC roster and the society's approved provider directory, then sends a Hindi task card to an eligible plumber already stored in one of those sources.
4. The first plumber does not accept within the allowed time, so the agent reminds and then reassigns the job without duplicating the dispatch.
5. The replacement plumber is an approved, community-contributed external provider—not someone discovered through an external phone book—so the agent creates a verified, time-bound gate pass and notifies security.
6. The plumber reports that a replacement part will cost ₹4,000. The agent pauses and presents an authorized person with approve, reject and request-another-quotation options.
7. After approval, the agent schedules the work, keeps the resident informed in Kannada and records every action.
8. It collects completion evidence and resident confirmation, reopening or escalating the request if completion is disputed.
9. Because the same pipe has failed repeatedly, the agent includes the pattern in the association's weekly decision digest with an owner and recommended next action.

This single scenario demonstrates multilingual coordination, cross-community workforce selection, failed-handoff recovery, bounded financial authority, access coordination, verified closure and governance follow-through.

## 11. Success Metrics

The prototype should make the following measurable:

- Time from request submission to acknowledgement
- Time from acknowledgement to assignment
- Percentage of tasks accepted without manager intervention
- Percentage resolved within the configured SLA
- Number of resident follow-ups per request
- Number of manager or volunteer interventions per request
- Coordinator minutes spent per request
- Number of communities or requests handled per AMC manager
- Successful reassignment rate
- Reopened-request rate
- Number of duplicate reports consolidated
- Number of weekly submissions converted into assigned action items
- Translation confirmation or correction rate

Any prototype measurements must be clearly labelled as simulated unless they come from an actual pilot.

## 12. Safety, Privacy and Reliability Requirements

- Apply role-based access to resident, worker, guard, manager and volunteer data.
- Collect only information necessary to perform the requested operation.
- Do not search public phone books, scrape provider details or inspect residents' private contacts.
- Record who contributed each provider, who verified it and whether the provider consented to WhatsApp job notifications.
- Route work only to approved, active and consenting provider records, with correction, removal and opt-out paths.
- Use explicit workflow states and unique action identifiers to prevent duplicate dispatches.
- Keep an immutable audit record of assignments, approvals, escalations and closures.
- Make passes and delegated permissions time-bound and revocable.
- Do not expose sensitive complaints in general summaries.
- Do not infer agreement or blame from complaint counts.
- Do not prioritize requests based on a resident's social influence or committee status.
- Do not evaluate workers through constant location surveillance.
- Route uncertain, dangerous or sensitive cases to humans.
- Provide a manual fallback when the agent or communication channel is unavailable.

## 13. Initial Pricing Hypothesis

ADDA's current public pricing page presents Connect, Manage and Govern packages but provides numerical pricing only on request. NeighborOps should differentiate through transparent pricing for a deliberately narrower operations layer, not by claiming to be a cheaper full ERP.

| Plan | Initial test price | Scope |
| --- | ---: | --- |
| Pilot | ₹999/month for 90 days | One community validating the workflow |
| Community | ₹2,999/month | Up to 300 homes and 600 agent-managed requests per month |
| Large Community | ₹7,499/month | Up to 1,000 homes and 2,500 requests per month |
| AMC Operations | ₹14,999/month | Up to 10 communities with pooled usage |

The price should include unlimited resident, worker, provider and delegate accounts. Production WhatsApp messaging should use the official Meta WhatsApp Business Cloud API. WhatsApp, SMS, telephony and custom-integration costs should be stated separately and passed through transparently. An unofficial QR-linked WhatsApp service may be used with a disposable number for a controlled hackathon demonstration, but it must not become a production dependency. These figures are hypotheses for customer interviews, not final commercial commitments.

## 14. Open Team Decisions

1. Which AMC agency or association can validate the problem with real request patterns?
2. Who owns and updates the multi-community worker roster?
3. May the prototype directly assign staff, or does an AMC supervisor need to confirm assignments?
4. Which two service categories and which language path will be demonstrated completely?
5. What evidence is required before each category can be closed?
6. What expenditure threshold always triggers approval?
7. Which permissions may a trusted household delegate receive?
8. Will the first resident interface be WhatsApp-style messaging, a web application or both?
9. Who may contribute provider details, and which committee or AMC role verifies them?
10. What consent evidence, duplicate checks, feedback rules and removal process apply to contributed providers?
9. Which existing system will be represented by the prototype connector?
10. Which competitor and customer claims require validation before the final pitch?

## 15. Competitive References

- [ADDA Desk — complaint-management capabilities](https://ind.adda.io/adda-desk)
- [ADDA packages and capability comparison](https://ind.adda.io/pricing)
- [ADDA platform and current AI features](https://ind.adda.io/)

## 16. One-Sentence Pitch

> **NeighborOps is a multilingual operations agent for RWAs and AMCs that works across existing tools, actively coordinates staff and vendors, recovers from failed handoffs, and preserves human control over money, safety and community policy.**
