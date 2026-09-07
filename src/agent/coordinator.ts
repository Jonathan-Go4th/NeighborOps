/**
 * Agentic coordinator — classifies intent, asks for missing information,
 * proposes deterministic commands, and records every turn.
 *
 * Non-negotiable rules (FR-4):
 * 1. The agent NEVER writes directly to operational storage.
 * 2. All mutations flow through application command handlers.
 * 3. Financial, dangerous and sensitive actions require human approval.
 * 4. The agent cannot bypass authorization or state machine checks.
 * 5. The system works entirely without an LLM — all reasoning is deterministic.
 */

import { v4 as uuidv4 } from "uuid";
import {
  type AgentTurn,
  type MaintenanceRequest,
  type User,
  type ServiceCategory,
  type RequestType,
} from "../domain/schemas.js";
import {
  translateToProcessingLanguage,
  classifyIntent,
  detectMissingFields,
  type DetectedIntent,
  type SupportedLanguage,
  type MissingFieldInfo,
} from "../adapters/local/language.js";
import { requireRole, canUseAgentCoordinator } from "../domain/authorization.js";
import { APPROVAL_THRESHOLD_RUPEES } from "../application/approvals.js";

// ---------------------------------------------------------------------------
// Agent tool definitions (read-only and controlled)
// ---------------------------------------------------------------------------

export type AgentToolName =
  | "GET_REQUEST"
  | "LIST_MY_REQUESTS"
  | "GET_WORKER_INBOX"
  | "GET_ELIGIBLE_PROVIDERS"
  | "PROPOSE_CREATE_REQUEST"
  | "PROPOSE_ASSIGN_WORKER"
  | "PROPOSE_ACCEPT_ASSIGNMENT"
  | "PROPOSE_REJECT_ASSIGNMENT"
  | "PROPOSE_SUBMIT_EVIDENCE"
  | "PROPOSE_CONFIRM_RESOLUTION"
  | "PROPOSE_DISPUTE_RESOLUTION"
  | "PROPOSE_REQUEST_APPROVAL"
  | "PROPOSE_ESCALATE"
  | "PROPOSE_CANCEL"
  | "PROPOSE_CREATE_GATE_PASS";

const READ_ONLY_TOOLS: Set<AgentToolName> = new Set([
  "GET_REQUEST",
  "LIST_MY_REQUESTS",
  "GET_WORKER_INBOX",
  "GET_ELIGIBLE_PROVIDERS",
]);

const APPROVAL_REQUIRED_TOOLS: Set<AgentToolName> = new Set([
  "PROPOSE_REQUEST_APPROVAL",
  "PROPOSE_ESCALATE",
]);

function requiresHumanApproval(tool: AgentToolName, payload: Record<string, unknown>): boolean {
  if (APPROVAL_REQUIRED_TOOLS.has(tool)) return true;
  if (tool === "PROPOSE_CREATE_REQUEST" && payload.urgency === "EMERGENCY") return true;
  if (
    tool === "PROPOSE_REQUEST_APPROVAL" &&
    typeof payload.amountInRupees === "number" &&
    payload.amountInRupees >= APPROVAL_THRESHOLD_RUPEES
  ) {
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Intent → RequestType + ServiceCategory mapping
// ---------------------------------------------------------------------------

function intentToRequestType(intent: DetectedIntent): RequestType {
  if (intent.startsWith("MAINTENANCE_")) return "MAINTENANCE";
  if (intent === "COMPLAINT") return "COMPLAINT";
  if (intent === "SUGGESTION") return "SUGGESTION";
  if (intent === "GATE_PASS") return "GATE_PASS";
  if (intent === "AMENITY") return "AMENITY";
  return "MAINTENANCE";
}

function intentToCategory(intent: DetectedIntent): ServiceCategory | undefined {
  switch (intent) {
    case "MAINTENANCE_PLUMBING":
      return "PLUMBING";
    case "MAINTENANCE_ELECTRICAL":
      return "ELECTRICAL";
    case "MAINTENANCE_HOUSEKEEPING":
      return "HOUSEKEEPING";
    case "MAINTENANCE_COMMON_AREA":
      return "COMMON_AREA_INCIDENT";
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------------------
// Response text generator
// ---------------------------------------------------------------------------

function buildResponseText(params: {
  intent: DetectedIntent;
  missingFields: MissingFieldInfo[];
  proposedTool: AgentToolName | undefined;
  requiresHumanApproval: boolean;
  safetyKeywords: string[];
  language: SupportedLanguage;
  requestId?: string;
}): string {
  const { intent, missingFields, proposedTool, requiresHumanApproval, safetyKeywords, language, requestId } =
    params;

  if (safetyKeywords.length > 0) {
    const msgs: Record<SupportedLanguage, string> = {
      en: `⚠️ Safety concern detected: ${safetyKeywords.join(", ")}. This requires immediate human review. Please contact management directly.`,
      kn: `⚠️ ಸುರಕ್ಷತಾ ಕಾಳಜಿ ಪತ್ತೆಯಾಗಿದೆ: ${safetyKeywords.join(", ")}. ದಯಮಾಡಿ ನಿರ್ವಹಣೆಯನ್ನು ನೇರವಾಗಿ ಸಂಪರ್ಕಿಸಿ.`,
      hi: `⚠️ सुरक्षा चिंता पाई गई: ${safetyKeywords.join(", ")}। कृपया सीधे प्रबंधन से संपर्क करें।`,
    };
    return msgs[language];
  }

  if (missingFields.length > 0) {
    const questions = missingFields
      .map((f) => f[`question${language.charAt(0).toUpperCase() + language.slice(1)}` as keyof MissingFieldInfo] as string)
      .join("\n• ");
    const prefixes: Record<SupportedLanguage, string> = {
      en: "I need a few more details:\n• ",
      kn: "ನನಗೆ ಇನ್ನಷ್ಟು ವಿವರಗಳು ಬೇಕು:\n• ",
      hi: "मुझे कुछ और जानकारी चाहिए:\n• ",
    };
    return prefixes[language] + questions;
  }

  if (requiresHumanApproval) {
    const msgs: Record<SupportedLanguage, string> = {
      en: "This action requires human approval. A manager will review and authorize shortly.",
      kn: "ಈ ಕ್ರಿಯೆಗೆ ಮಾನವ ಅನುಮೋದನೆ ಅಗತ್ಯವಿದೆ. ಮ್ಯಾನೇಜರ್ ಶೀಘ್ರದಲ್ಲಿ ಪರಿಶೀಲಿಸುತ್ತಾರೆ.",
      hi: "इस कार्रवाई के लिए मानव अनुमोदन की आवश्यकता है। प्रबंधक जल्द ही समीक्षा करेगा।",
    };
    return msgs[language];
  }

  if (proposedTool === "PROPOSE_CREATE_REQUEST") {
    const msgs: Record<SupportedLanguage, string> = {
      en: `I've understood your request. Shall I submit it for you? (${intent})`,
      kn: `ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ. ನಿಮ್ಮ ಪರವಾಗಿ ಸಲ್ಲಿಸಲಾ? (${intent})`,
      hi: `मैंने आपका अनुरोध समझ लिया है। क्या मैं इसे आपकी ओर से सबमिट करूं? (${intent})`,
    };
    return msgs[language];
  }

  if (requestId) {
    const msgs: Record<SupportedLanguage, string> = {
      en: `Request ${requestId} has been updated.`,
      kn: `ವಿನಂತಿ ${requestId} ಅಪ್‌ಡೇಟ್ ಮಾಡಲಾಗಿದೆ.`,
      hi: `अनुरोध ${requestId} अपडेट किया गया है।`,
    };
    return msgs[language];
  }

  const msgs: Record<SupportedLanguage, string> = {
    en: "I've noted your message. How can I help you?",
    kn: "ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ನಾನು ಗಮನಿಸಿದ್ದೇನೆ. ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?",
    hi: "मैंने आपका संदेश नोट कर लिया है। मैं आपकी कैसे मदद कर सकता हूं?",
  };
  return msgs[language];
}

// ---------------------------------------------------------------------------
// Main coordinator
// ---------------------------------------------------------------------------

export interface CoordinatorInput {
  tenantId: string;
  sessionId: string;
  actor: User;
  inputText: string;
  inputLanguage: SupportedLanguage;
  existingRequest?: MaintenanceRequest;
  communityId: string;
}

export interface CoordinatorOutput {
  turn: AgentTurn;
  proposedCommand: AgentToolName | undefined;
  proposedPayload: Record<string, unknown>;
  requiresHumanApproval: boolean;
  readyToExecute: boolean;
  missingFields: MissingFieldInfo[];
  safetyKeywordsDetected: string[];
}

/**
 * Process one conversational turn. Returns a proposal — the caller decides
 * whether to execute the proposed command via the appropriate application service.
 *
 * The coordinator never mutates storage directly.
 */
export function processAgentTurn(input: CoordinatorInput): CoordinatorOutput {
  const { tenantId, sessionId, actor, inputText, inputLanguage, existingRequest, communityId } =
    input;

  requireRole(actor.role, canUseAgentCoordinator, "use the agent coordinator");

  // 1. Translate to English for processing
  const translation = translateToProcessingLanguage(inputText, inputLanguage);

  // 2. Classify intent
  const intent = classifyIntent(translation.translatedText);
  const requestType = intentToRequestType(intent);
  const category = intentToCategory(intent);

  // 3. Detect missing fields
  const missingFieldInfos = detectMissingFields({
    intent,
    hasUnit: !!existingRequest?.location.unit,
    hasTower: !!existingRequest?.location.tower,
    hasCategory: !!category || !!existingRequest?.category,
  });

  // 4. Determine proposed tool
  let proposedTool: AgentToolName | undefined;
  let proposedPayload: Record<string, unknown> = {};

  if (translation.safetyKeywordsDetected.length > 0) {
    proposedTool = "PROPOSE_ESCALATE";
    proposedPayload = {
      requestId: existingRequest?.requestId,
      reason: `Safety concern: ${translation.safetyKeywordsDetected.join(", ")}`,
    };
  } else if (missingFieldInfos.length === 0) {
    if (!existingRequest) {
      proposedTool = "PROPOSE_CREATE_REQUEST";
      proposedPayload = {
        type: requestType,
        category,
        originalMessage: inputText,
        originalLanguage: inputLanguage,
        urgency: translation.translatedText.toLowerCase().includes("urgent") ||
          translation.translatedText.toLowerCase().includes("immediately") ||
          translation.translatedText.toLowerCase().includes("emergency")
          ? "URGENT"
          : "NORMAL",
        location: { communityId },
      };
    } else if (existingRequest.status === "EVIDENCE_SUBMITTED") {
      const lower = translation.translatedText.toLowerCase();
      if (
        lower.includes("ok") ||
        lower.includes("good") ||
        lower.includes("confirm") ||
        lower.includes("done") ||
        lower.includes("fixed")
      ) {
        proposedTool = "PROPOSE_CONFIRM_RESOLUTION";
        proposedPayload = { requestId: existingRequest.requestId };
      } else if (
        lower.includes("not") ||
        lower.includes("wrong") ||
        lower.includes("still") ||
        lower.includes("dispute")
      ) {
        proposedTool = "PROPOSE_DISPUTE_RESOLUTION";
        proposedPayload = {
          requestId: existingRequest.requestId,
          reason: translation.translatedText,
        };
      }
    }
  }

  const needsApproval = proposedTool ? requiresHumanApproval(proposedTool, proposedPayload) : false;
  const readyToExecute = missingFieldInfos.length === 0 && !needsApproval && !!proposedTool;

  // 5. Build response text
  const responseText = buildResponseText({
    intent,
    missingFields: missingFieldInfos,
    proposedTool,
    requiresHumanApproval: needsApproval,
    safetyKeywords: translation.safetyKeywordsDetected,
    language: inputLanguage,
    requestId: existingRequest?.requestId,
  });

  // 6. Record the turn (agent never persists — caller stores this)
  const turn: AgentTurn = {
    tenantId,
    turnId: uuidv4(),
    sessionId,
    requestId: existingRequest?.requestId,
    actorUserId: actor.userId,
    inputText,
    inputLanguage,
    translatedText: translation.translatedText,
    detectedIntent: intent,
    missingFields: missingFieldInfos.map((f) => f.field),
    proposedCommand: proposedTool,
    proposedPayload,
    requiresHumanApproval: needsApproval,
    approvalReason: needsApproval
      ? `Proposed action ${proposedTool} requires human authorization`
      : undefined,
    commandExecuted: false,
    commandResult: {},
    responseText,
    responseLanguage: inputLanguage,
    createdAt: new Date().toISOString(),
  };

  return {
    turn,
    proposedCommand: proposedTool,
    proposedPayload,
    requiresHumanApproval: needsApproval,
    readyToExecute,
    missingFields: missingFieldInfos,
    safetyKeywordsDetected: translation.safetyKeywordsDetected,
  };
}
