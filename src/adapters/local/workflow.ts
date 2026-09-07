/**
 * Local workflow adapter — deterministic background job scheduler.
 *
 * In production (Task 3+), this is replaced by Step Functions / EventBridge.
 * Locally we maintain an in-memory job queue that the server polls.
 */

import { v4 as uuidv4 } from "uuid";
import type { ScheduledJob, ScheduledJobType } from "../../domain/schemas.js";

interface ScheduledJobEntry {
  job: ScheduledJob;
  handler?: (job: ScheduledJob) => Promise<void>;
}

const jobs = new Map<string, ScheduledJobEntry>();

/**
 * Schedule a background job.
 */
export function scheduleJob(params: {
  tenantId: string;
  jobType: ScheduledJobType;
  subjectId: string;
  scheduledAt: Date;
  payload?: Record<string, unknown>;
  now: Date;
}): ScheduledJob {
  const { tenantId, jobType, subjectId, scheduledAt, payload, now } = params;
  const job: ScheduledJob = {
    tenantId,
    jobId: uuidv4(),
    jobType,
    subjectId,
    scheduledAt: scheduledAt.toISOString(),
    cancelled: false,
    payload: payload ?? {},
    createdAt: now.toISOString(),
  };
  jobs.set(job.jobId, { job });
  return job;
}

/**
 * Cancel a scheduled job.
 */
export function cancelJob(jobId: string): boolean {
  const entry = jobs.get(jobId);
  if (!entry) return false;
  entry.job = { ...entry.job, cancelled: true };
  jobs.set(jobId, entry);
  return true;
}

/**
 * Get all pending jobs due by a specific time.
 */
export function getDueJobs(now: Date): ScheduledJob[] {
  const due: ScheduledJob[] = [];
  for (const { job } of jobs.values()) {
    if (!job.cancelled && !job.processedAt && new Date(job.scheduledAt) <= now) {
      due.push(job);
    }
  }
  return due.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
}

/**
 * Mark a job as processed.
 */
export function markJobProcessed(jobId: string, now: Date): void {
  const entry = jobs.get(jobId);
  if (!entry) return;
  entry.job = { ...entry.job, processedAt: now.toISOString() };
  jobs.set(jobId, entry);
}

/**
 * Clear all jobs (for test isolation).
 */
export function clearJobs(): void {
  jobs.clear();
}

/**
 * Get a specific job by id.
 */
export function getJob(jobId: string): ScheduledJob | undefined {
  return jobs.get(jobId)?.job;
}

/**
 * Convenience: schedule a reminder N minutes from now.
 */
export function scheduleReminder(params: {
  tenantId: string;
  subjectId: string;
  delayMinutes: number;
  recipientUserId: string;
  templateKey: string;
  now: Date;
}): ScheduledJob {
  const { delayMinutes, now, ...rest } = params;
  const scheduledAt = new Date(now.getTime() + delayMinutes * 60 * 1000);
  return scheduleJob({
    ...rest,
    tenantId: params.tenantId,
    jobType: "REMINDER",
    subjectId: params.subjectId,
    scheduledAt,
    payload: { recipientUserId: params.recipientUserId, templateKey: params.templateKey },
    now,
  });
}

/**
 * Convenience: schedule an assignment timeout.
 */
export function scheduleAssignmentTimeout(params: {
  tenantId: string;
  assignmentId: string;
  requestId: string;
  timeoutAt: Date;
  now: Date;
}): ScheduledJob {
  return scheduleJob({
    tenantId: params.tenantId,
    jobType: "ASSIGNMENT_TIMEOUT",
    subjectId: params.assignmentId,
    scheduledAt: params.timeoutAt,
    payload: { assignmentId: params.assignmentId, requestId: params.requestId },
    now: params.now,
  });
}

/**
 * Convenience: schedule request expiry.
 */
export function scheduleRequestExpiry(params: {
  tenantId: string;
  requestId: string;
  expiresAt: Date;
  now: Date;
}): ScheduledJob {
  return scheduleJob({
    tenantId: params.tenantId,
    jobType: "REQUEST_EXPIRY",
    subjectId: params.requestId,
    scheduledAt: params.expiresAt,
    payload: { requestId: params.requestId },
    now: params.now,
  });
}
