import * as cdk from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as logs from 'aws-cdk-lib/aws-logs';

import { BlocksStack, BlocksPresets } from '@aws-blocks/blocks/cdk';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { getStackName } from '@aws-blocks/blocks/scripts';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = new cdk.App();

const sandboxMode = app.node.tryGetContext('sandboxMode') === 'true';
const projectRoot = app.node.tryGetContext('projectRoot') || process.cwd();

// Always deploy to us-east-1 where all required services (Bedrock, Translate,
// Transcribe, Step Functions) are available.
const env: cdk.Environment = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: 'us-east-1',
};

const stackName = getStackName({ sandbox: sandboxMode, projectRoot });
export const blocksStack = await BlocksStack.create(app, stackName, {
  backendHandlerPath: join(__dirname, 'index.handler.ts'),
  backendCDKPath: join(__dirname, 'index.ts'),
  defaults: sandboxMode ? BlocksPresets.sandbox : BlocksPresets.production,
  env,
});

if (sandboxMode) {
  // Tell the runtime that cookies need cross-domain attributes (frontend on
  // localhost, API on API Gateway — different registrable domains).
  blocksStack.handler.addEnvironment('BLOCKS_SANDBOX', 'true');
}

// ---------------------------------------------------------------------------
// CloudWatch log retention — avoid unbounded log accumulation.
// Lambda log groups created by Blocks inherit the default (never expire);
// set a sensible retention period for the handler log group explicitly.
// ---------------------------------------------------------------------------
const handlerLogGroup = new logs.LogGroup(blocksStack, 'HandlerLogGroup', {
  logGroupName: `/aws/lambda/${blocksStack.handler.functionName}`,
  retention: sandboxMode ? logs.RetentionDays.ONE_WEEK : logs.RetentionDays.ONE_MONTH,
  removalPolicy: sandboxMode ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
});

// ---------------------------------------------------------------------------
// AWS Budgets — alert when monthly spend exceeds the configured threshold.
// Set BUDGET_ALERT_USD and BUDGET_ALERT_EMAIL before deploying.
// ---------------------------------------------------------------------------
const budgetAlertUsd = process.env.BUDGET_ALERT_USD ?? '20';
const budgetAlertEmail = process.env.BUDGET_ALERT_EMAIL;

if (budgetAlertEmail) {
  new budgets.CfnBudget(blocksStack, 'MonthlyBudget', {
    budget: {
      budgetName: `${stackName}-monthly`,
      budgetType: 'COST',
      timeUnit: 'MONTHLY',
      budgetLimit: {
        amount: Number(budgetAlertUsd),
        unit: 'USD',
      },
    },
    notificationsWithSubscribers: [
      {
        notification: {
          notificationType: 'ACTUAL',
          comparisonOperator: 'GREATER_THAN',
          threshold: 80,
          thresholdType: 'PERCENTAGE',
        },
        subscribers: [{ subscriptionType: 'EMAIL', address: budgetAlertEmail }],
      },
      {
        notification: {
          notificationType: 'FORECASTED',
          comparisonOperator: 'GREATER_THAN',
          threshold: 100,
          thresholdType: 'PERCENTAGE',
        },
        subscribers: [{ subscriptionType: 'EMAIL', address: budgetAlertEmail }],
      },
    ],
  });
}
