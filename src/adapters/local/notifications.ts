/**
 * Local notification adapter — mock delivery with retry and dead-letter.
 *
 * In production (Task 3+), this is replaced by a WhatsApp/SMS adapter.
 * The contract is identical; only the delivery mechanism changes.
 */

import { v4 as uuidv4 } from "uuid";
import type { Notification, NotificationStatus } from "../../domain/schemas.js";
import type { SupportedLanguage } from "./language.js";

export const MAX_DELIVERY_ATTEMPTS = 3;

export interface NotificationTemplate {
  templateKey: string;
  en: string;
  kn: string;
  hi: string;
}

/** Template catalogue — substitution uses {key} syntax */
export const TEMPLATES: Record<string, NotificationTemplate> = {
  REQUEST_CREATED: {
    templateKey: "REQUEST_CREATED",
    en: "Your request {requestId} has been received. We will get back to you shortly.",
    kn: "ನಿಮ್ಮ ವಿನಂತಿ {requestId} ಸ್ವೀಕರಿಸಲಾಗಿದೆ. ನಾವು ಶೀಘ್ರದಲ್ಲಿ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸುತ್ತೇವೆ.",
    hi: "आपका अनुरोध {requestId} प्राप्त हुआ है। हम जल्द ही आपसे संपर्क करेंगे।",
  },
  NEEDS_MORE_INFO: {
    templateKey: "NEEDS_MORE_INFO",
    en: "We need more information to process your request {requestId}: {missingFields}",
    kn: "ನಿಮ್ಮ ವಿನಂತಿ {requestId} ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ಹೆಚ್ಚಿನ ಮಾಹಿತಿ ಅಗತ್ಯವಿದೆ: {missingFields}",
    hi: "आपके अनुरोध {requestId} को संसाधित करने के लिए अधिक जानकारी चाहिए: {missingFields}",
  },
  ASSIGNMENT_OFFERED: {
    templateKey: "ASSIGNMENT_OFFERED",
    en: "You have a new job assignment: {requestId} — {description}. Please accept or reject within 4 hours.",
    kn: "ನಿಮಗೆ ಹೊಸ ಕೆಲಸ ನಿಯೋಜನೆ ಇದೆ: {requestId} — {description}. ದಯಮಾಡಿ 4 ಗಂಟೆಗಳಲ್ಲಿ ಸ್ವೀಕರಿಸಿ ಅಥವಾ ನಿರಾಕರಿಸಿ.",
    hi: "आपके लिए एक नया काम है: {requestId} — {description}. कृपया 4 घंटे के भीतर स्वीकार या अस्वीकार करें।",
  },
  ASSIGNMENT_ACCEPTED: {
    templateKey: "ASSIGNMENT_ACCEPTED",
    en: "Good news! Your request {requestId} has been accepted by {workerName}. Work will begin shortly.",
    kn: "ಒಳ್ಳೆಯ ಸುದ್ದಿ! ನಿಮ್ಮ ವಿನಂತಿ {requestId} ಅನ್ನು {workerName} ಸ್ವೀಕರಿಸಿದ್ದಾರೆ.",
    hi: "अच्छी खबर! आपका अनुरोध {requestId} {workerName} ने स्वीकार कर लिया है।",
  },
  ASSIGNMENT_REJECTED: {
    templateKey: "ASSIGNMENT_REJECTED",
    en: "Your request {requestId} could not be accepted by the assigned worker. We are finding another.",
    kn: "ನಿಮ್ಮ ವಿನಂತಿ {requestId} ನಿಯೋಜಿತ ಕಾರ್ಮಿಕರು ಸ್ವೀಕರಿಸಲಿಲ್ಲ. ನಾವು ಇನ್ನೊಬ್ಬರನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ.",
    hi: "आपका अनुरोध {requestId} असाइन किए गए कर्मचारी ने स्वीकार नहीं किया। हम दूसरा ढूंढ रहे हैं।",
  },
  WORK_COMPLETED: {
    templateKey: "WORK_COMPLETED",
    en: "Work on request {requestId} has been completed. Please confirm or dispute within 48 hours.",
    kn: "ವಿನಂತಿ {requestId} ನಲ್ಲಿ ಕೆಲಸ ಮಾಡಿ ಮುಗಿಸಲಾಗಿದೆ. ದಯಮಾಡಿ 48 ಗಂಟೆಗಳಲ್ಲಿ ದೃಢೀಕರಿಸಿ ಅಥವಾ ವಿವಾದ ಮಾಡಿ.",
    hi: "अनुरोध {requestId} पर काम पूरा हो गया है। कृपया 48 घंटे के भीतर पुष्टि करें या विवाद करें।",
  },
  REMINDER: {
    templateKey: "REMINDER",
    en: "Reminder: Request {requestId} is waiting for your action.",
    kn: "ಜ್ಞಾಪನೆ: ವಿನಂತಿ {requestId} ನಿಮ್ಮ ಕ್ರಮಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ.",
    hi: "अनुस्मारक: अनुरोध {requestId} आपकी कार्रवाई की प्रतीक्षा कर रहा है।",
  },
  APPROVAL_REQUIRED: {
    templateKey: "APPROVAL_REQUIRED",
    en: "Request {requestId} requires your approval. Reason: {reason}. Amount: ₹{amount}",
    kn: "ವಿನಂತಿ {requestId} ಗೆ ನಿಮ್ಮ ಅನುಮೋದನೆ ಅಗತ್ಯ. ಕಾರಣ: {reason}. ಮೊತ್ತ: ₹{amount}",
    hi: "अनुरोध {requestId} के लिए आपकी अनुमोदन की आवश्यकता है। कारण: {reason}। राशि: ₹{amount}",
  },
  RESOLVED: {
    templateKey: "RESOLVED",
    en: "Your request {requestId} has been resolved. Thank you for your patience.",
    kn: "ನಿಮ್ಮ ವಿನಂತಿ {requestId} ಪರಿಹರಿಸಲಾಗಿದೆ. ಸಹನೆಗಾಗಿ ಧನ್ಯವಾದಗಳು.",
    hi: "आपका अनुरोध {requestId} हल हो गया है। आपकी प्रतीक्षा के लिए धन्यवाद।",
  },
  ESCALATED: {
    templateKey: "ESCALATED",
    en: "Request {requestId} has been escalated to management. Reason: {reason}",
    kn: "ವಿನಂತಿ {requestId} ಅನ್ನು ನಿರ್ವಹಣೆಗೆ ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಲಾಗಿದೆ. ಕಾರಣ: {reason}",
    hi: "अनुरोध {requestId} को प्रबंधन को एस्केलेट किया गया है। कारण: {reason}",
  },
  GATE_PASS_CREATED: {
    templateKey: "GATE_PASS_CREATED",
    en: "Gate pass {passId} has been created for {visitorName} visiting {unit}. Valid until {validUntil}.",
    kn: "ಗೇಟ್ ಪಾಸ್ {passId} {unit} ಭೇಟಿ ನೀಡುವ {visitorName} ಗೆ ರಚಿಸಲಾಗಿದೆ. {validUntil} ವರೆಗೆ ಮಾನ್ಯ.",
    hi: "गेट पास {passId} {unit} आने वाले {visitorName} के लिए बनाया गया है। {validUntil} तक वैध।",
  },
};

function substitute(template: string, payload: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => payload[key] ?? `{${key}}`);
}

export interface NotificationDeliveryResult {
  notificationId: string;
  channel: string;
  delivered: boolean;
  attemptedAt: string;
  errorMessage?: string;
}

/**
 * Build a notification record. Does NOT deliver — the caller persists it.
 */
export function buildNotification(params: {
  tenantId: string;
  recipientUserId: string;
  recipientPhone?: string;
  templateKey: string;
  language: SupportedLanguage;
  payload: Record<string, string>;
  now: Date;
}): Notification {
  const { tenantId, recipientUserId, recipientPhone, templateKey, language, payload, now } = params;
  const ts = now.toISOString();
  return {
    tenantId,
    notificationId: uuidv4(),
    channel: "IN_APP",
    recipientUserId,
    recipientPhone,
    templateKey,
    language,
    payload,
    status: "PENDING",
    attempts: 0,
    createdAt: ts,
  };
}

/**
 * Attempt delivery (mock). Returns updated notification.
 * In local mode, delivery always succeeds on first attempt.
 */
export function attemptDelivery(
  notification: Notification,
  now: Date,
): Notification {
  const ts = now.toISOString();
  const attempts = notification.attempts + 1;

  // Simulate: local mode always succeeds
  const template = TEMPLATES[notification.templateKey];
  if (!template) {
    return {
      ...notification,
      status: "DEAD_LETTER" as NotificationStatus,
      attempts,
      lastAttemptAt: ts,
      errorMessage: `Unknown template: ${notification.templateKey}`,
    };
  }

  const body = template[notification.language as keyof Omit<NotificationTemplate, "templateKey">];
  const rendered = substitute(body, notification.payload);
  console.log(
    `[NOTIFICATION] ${notification.channel} → ${notification.recipientUserId} (${notification.language}): ${rendered}`,
  );

  return {
    ...notification,
    status: "SENT" as NotificationStatus,
    attempts,
    lastAttemptAt: ts,
    sentAt: ts,
  };
}

/**
 * Mark a failed delivery — increment attempts; move to dead-letter if exhausted.
 */
export function markDeliveryFailed(
  notification: Notification,
  errorMessage: string,
  now: Date,
): Notification {
  const attempts = notification.attempts + 1;
  const status: NotificationStatus =
    attempts >= MAX_DELIVERY_ATTEMPTS ? "DEAD_LETTER" : "FAILED";
  return {
    ...notification,
    status,
    attempts,
    lastAttemptAt: now.toISOString(),
    errorMessage,
  };
}
