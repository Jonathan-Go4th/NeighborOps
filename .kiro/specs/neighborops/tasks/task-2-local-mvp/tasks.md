# Task 2 — Local Agentic MVP and Complete Demonstration

## Objective

Build the complete local demonstration using AWS Blocks and mock external connectors.

## Checklist

- [ ] Build resident request and status views.
- [ ] Build worker task inbox and manager exception view.
- [ ] Implement assignment, acceptance, rejection, reminder and reassignment.
- [ ] Implement unfulfilled, expired, cancelled, escalated and reopened outcomes.
- [ ] Add approved-provider routing and explicit plumber selection.
- [ ] Add the AWS Blocks Agent and Strands coordinator.
- [ ] Add read-only and controlled agent tools.
- [ ] Validate structured agent output.
- [ ] Add English, Kannada and Hindi fixtures.
- [ ] Preserve original messages and protected values during translation.
- [ ] Add local background jobs, schedules, real-time updates and evidence storage.
- [ ] Add gate-pass creation and verification.
- [ ] Add human approval for the ₹4,000 example expense.
- [ ] Add weekly complaint/suggestion digest.
- [ ] Add mock WhatsApp and society/AMC connectors.
- [ ] Run end-to-end and adversarial tests.

## Deliverables

- Local resident, worker and reviewer flows
- Agent tool trace and structured output
- Complete pipe-leak demonstration
- Failure-recovery tests
- Demo script

## Acceptance criteria

The pipe-leak scenario runs locally from Kannada intake through provider routing, reassignment, gate pass, human approval, evidence and resident confirmation. The agent cannot directly mutate operational data.

