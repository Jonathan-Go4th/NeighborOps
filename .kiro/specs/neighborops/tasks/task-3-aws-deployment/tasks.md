# Task 3 — AWS Deployment and Parity Validation

## Objective

Deploy the local MVP to an AWS development environment and verify parity with local behaviour.

## Checklist

- [ ] Configure AWS credentials outside the repository.
- [ ] Bootstrap CDK in the target account and `ap-south-1`.
- [ ] Deploy a sandbox and then a development environment.
- [ ] Verify Cognito authentication and role claims.
- [ ] Verify DynamoDB or the selected managed data Block.
- [ ] Verify S3 evidence uploads and restricted downloads.
- [ ] Verify SQS/Lambda background jobs and retries.
- [ ] Verify EventBridge scheduled processing.
- [ ] Verify API Gateway real-time updates where enabled.
- [ ] Enable and test Bedrock access for the Agent Block.
- [ ] Deploy the frontend.
- [ ] Add CloudWatch logs, metrics and budget alerts.
- [ ] Replay all Stage 2 end-to-end tests against AWS.
- [ ] Test tenant isolation and least-privilege access.

## Constraints

Do not rewrite business logic at deployment time. Preserve Block IDs and use the same schemas, commands and acceptance tests.

## Deliverables

- Deployed AWS development URL
- Deployment documentation
- Cloud resource and permission verification
- Local-versus-cloud parity test report

## Acceptance criteria

The complete local MVP works on AWS with real authentication, persistence, evidence storage, background jobs, scheduled work and Bedrock inference.

