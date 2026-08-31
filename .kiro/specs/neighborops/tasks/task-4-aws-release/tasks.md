# Task 4 — AWS-Native Integrations and Release Hardening

## Objective

Add durable AWS workflows, real communication integrations and release controls.

## Checklist

- [ ] Add a Step Functions Standard adapter for long waits and approval callbacks.
- [ ] Preserve the local workflow adapter and shared domain rules.
- [ ] Add Amazon Translate with protected-value and terminology tests.
- [ ] Add optional short voice-note processing with Amazon Transcribe.
- [ ] Integrate the official Meta WhatsApp Cloud API.
- [ ] Add inbound webhooks, outbound templates and delivery status.
- [ ] Add provider opt-out and consent withdrawal.
- [ ] Add dead-letter handling for failed notifications.
- [ ] Store credentials in managed configuration or secrets.
- [ ] Add IAM, tenant-isolation, retention and revocation reviews.
- [ ] Add CloudWatch alarms, correlation IDs and operational dashboards.
- [ ] Run multilingual, safety, privacy and cost-limit evaluations.
- [ ] Finalize README, architecture diagram and demo video.
- [ ] Tag the release in Git.

## Constraints

Step Functions, Translate, Transcribe and WhatsApp must be integrated behind adapters or custom Blocks/CDK additions. They must not leak AWS-specific assumptions into the domain layer.

## Deliverables

- Durable AWS workflow
- Real or documented communication connector
- Security and observability checklist
- Evaluation results
- Hackathon-ready release package

## Acceptance criteria

The deployed demonstration supports durable waits, human approval, auditable notifications, failure recovery, multilingual handling and reproducible setup from the repository.

