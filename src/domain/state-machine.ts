import type { RequestStatus } from "./schemas.js";

export type RequestEvent =
  | "SUBMIT"
  | "REQUEST_INFO"
  | "INFO_PROVIDED"
  | "VALIDATE"
  | "OFFER"
  | "ACCEPT"
  | "BEGIN_WORK"
  | "REQUEST_APPROVAL"
  | "APPROVAL_GRANTED"
  | "APPROVAL_REJECTED"
  | "SUBMIT_EVIDENCE"
  | "RESIDENT_CONFIRMS"
  | "RESIDENT_DISPUTES"
  | "NO_ACCEPTANCE"
  | "RETRY"
  | "ESCALATE"
  | "EXPIRE"
  | "CANCEL"
  | "REJECT";

export const TERMINAL_STATES = new Set<RequestStatus>([
  "RESOLVED",
  "EXPIRED",
  "ESCALATED",
  "CANCELLED",
  "REJECTED",
]);

type Transition = {
  readonly from: RequestStatus[];
  readonly event: RequestEvent;
  readonly to: RequestStatus;
};

const TRANSITIONS: Transition[] = [
  { from: ["SUBMITTED"], event: "REQUEST_INFO", to: "NEEDS_INFO" },
  { from: ["SUBMITTED"], event: "VALIDATE", to: "VALIDATED" },
  { from: ["NEEDS_INFO"], event: "INFO_PROVIDED", to: "SUBMITTED" },
  { from: ["VALIDATED", "REOPENED"], event: "OFFER", to: "OFFERED" },
  { from: ["OFFERED"], event: "OFFER", to: "OFFERED" },
  { from: ["OFFERED"], event: "ACCEPT", to: "ASSIGNED" },
  { from: ["OFFERED"], event: "NO_ACCEPTANCE", to: "UNFULFILLED" },
  { from: ["ASSIGNED"], event: "BEGIN_WORK", to: "IN_PROGRESS" },
  { from: ["ASSIGNED", "IN_PROGRESS"], event: "REQUEST_APPROVAL", to: "APPROVAL_PENDING" },
  { from: ["APPROVAL_PENDING"], event: "APPROVAL_GRANTED", to: "IN_PROGRESS" },
  { from: ["APPROVAL_PENDING"], event: "APPROVAL_REJECTED", to: "ESCALATED" },
  { from: ["IN_PROGRESS"], event: "SUBMIT_EVIDENCE", to: "EVIDENCE_SUBMITTED" },
  { from: ["EVIDENCE_SUBMITTED"], event: "RESIDENT_CONFIRMS", to: "RESOLVED" },
  { from: ["EVIDENCE_SUBMITTED"], event: "RESIDENT_DISPUTES", to: "REOPENED" },
  { from: ["UNFULFILLED"], event: "RETRY", to: "OFFERED" },
  { from: ["UNFULFILLED"], event: "EXPIRE", to: "EXPIRED" },
  {
    from: [
      "SUBMITTED", "NEEDS_INFO", "VALIDATED", "OFFERED",
      "ASSIGNED", "IN_PROGRESS", "APPROVAL_PENDING",
      "EVIDENCE_SUBMITTED", "REOPENED", "UNFULFILLED",
    ],
    event: "ESCALATE",
    to: "ESCALATED",
  },
  {
    from: [
      "SUBMITTED", "NEEDS_INFO", "VALIDATED", "OFFERED",
      "ASSIGNED", "UNFULFILLED",
    ],
    event: "CANCEL",
    to: "CANCELLED",
  },
  { from: ["SUBMITTED", "NEEDS_INFO", "VALIDATED"], event: "REJECT", to: "REJECTED" },
];

const transitionMap = new Map<string, RequestStatus>();
for (const t of TRANSITIONS) {
  for (const from of t.from) {
    const key = `${from}:${t.event}`;
    if (transitionMap.has(key)) {
      throw new Error(`Duplicate transition: ${key}`);
    }
    transitionMap.set(key, t.to);
  }
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly currentState: RequestStatus,
    public readonly event: RequestEvent,
  ) {
    super(`Invalid transition: ${currentState} + ${event}`);
    this.name = "InvalidTransitionError";
  }
}

export function applyEvent(
  currentState: RequestStatus,
  event: RequestEvent,
): RequestStatus {
  if (TERMINAL_STATES.has(currentState)) {
    throw new InvalidTransitionError(currentState, event);
  }
  const key = `${currentState}:${event}`;
  const next = transitionMap.get(key);
  if (next === undefined) {
    throw new InvalidTransitionError(currentState, event);
  }
  return next;
}

export function canApplyEvent(
  currentState: RequestStatus,
  event: RequestEvent,
): boolean {
  if (TERMINAL_STATES.has(currentState)) return false;
  return transitionMap.has(`${currentState}:${event}`);
}

export function availableEvents(currentState: RequestStatus): RequestEvent[] {
  if (TERMINAL_STATES.has(currentState)) return [];
  const events: RequestEvent[] = [];
  for (const [key] of transitionMap) {
    if (key.startsWith(`${currentState}:`)) {
      events.push(key.slice(currentState.length + 1) as RequestEvent);
    }
  }
  return events;
}
