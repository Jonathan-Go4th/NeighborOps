/**
 * Local language adapter — mock translation and keyword classification.
 *
 * Rules (FR-5):
 * - Original text and translated text are stored separately.
 * - Names, unit numbers, tower names, costs, measurements and vehicle numbers
 *   are preserved verbatim using placeholder substitution.
 * - Ambiguous safety-related translations produce a requiresConfirmation flag.
 * - No real external API is called; the local adapter uses a fixture dictionary.
 */

export type SupportedLanguage = "en" | "kn" | "hi";

/** Words to preserve verbatim across translation (extracted by pattern) */
const PRESERVE_PATTERNS: RegExp[] = [
  /\b[A-Z]\d+\b/g,                   // unit numbers like A101, B3
  /Tower\s+[A-Z]/gi,                  // Tower B, Tower C
  /₹[\d,]+/g,                          // currency amounts
  /\+91[-\s]?\d{10}/g,                 // phone numbers
  /[A-Z]{2}\d{2}[A-Z]{2}\d{4}/g,      // vehicle numbers KA01AB1234
  /\b\d+\s*(mm|cm|m|ft|inch|litres?|liters?|kg|ltr)\b/gi, // measurements
];

function extractProtectedTokens(text: string): { sanitized: string; tokens: Map<string, string> } {
  const tokens = new Map<string, string>();
  let sanitized = text;
  let counter = 0;
  for (const pattern of PRESERVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, (match) => {
      const key = `__TOKEN_${counter++}__`;
      tokens.set(key, match);
      return key;
    });
  }
  return { sanitized, tokens };
}

function restoreProtectedTokens(text: string, tokens: Map<string, string>): string {
  let restored = text;
  for (const [key, value] of tokens) {
    restored = restored.replaceAll(key, value);
  }
  return restored;
}

// ---------------------------------------------------------------------------
// Fixture translations — Kannada and Hindi phrase mappings
// ---------------------------------------------------------------------------

/** Simple phrase-level substitution for demo purposes */
const KANNADA_TO_ENGLISH: [RegExp, string][] = [
  [/ನೀರು\s+ಸೋರುತ್ತಿದೆ/i, "water is leaking"],
  [/ಪೈಪ್\s+ಒಡೆದಿದೆ/i, "pipe is broken"],
  [/ಪ್ಲಂಬಿಂಗ\s+ಸಮಸ್ಯೆ/i, "plumbing problem"],
  [/ಲಿಫ್ಟ್/i, "lift"],
  [/ಮನೆ/i, "flat"],
  [/ಮನೆ\s+ಸ್ವಚ್ಛಗೊಳಿಸಿ/i, "clean the flat"],
  [/ಸ್ವಚ್ಛತೆ/i, "cleaning"],
  [/ಬಾಗಿಲು/i, "door"],
  [/ವಿದ್ಯುತ್/i, "electricity"],
  [/ನಲ್ಲಿ/i, "tap"],
  [/ತಕ್ಷಣ/i, "immediately"],
  [/ಜರೂರಿ/i, "urgent"],
];

const HINDI_TO_ENGLISH: [RegExp, string][] = [
  [/पानी\s+लीक/i, "water leak"],
  [/पाइप\s+टूट/i, "pipe broken"],
  [/प्लंबिंग\s+समस्या/i, "plumbing problem"],
  [/लिफ्ट/i, "lift"],
  [/फ्लैट/i, "flat"],
  [/सफाई/i, "cleaning"],
  [/बिजली/i, "electricity"],
  [/नल/i, "tap"],
  [/तुरंत/i, "immediately"],
  [/जरूरी/i, "urgent"],
  [/पानी\s+आ\s+नहीं\s+रहा/i, "no water supply"],
];

/** Safety-related terms that should trigger confirmation */
const SAFETY_KEYWORDS_EN = [
  "gas leak",
  "gas leaking",
  "fire",
  "explosion",
  "shock",
  "electrocution",
  "flooding",
  "flood",
  "structural damage",
  "wall crack",
  "ceiling crack",
];

function translateToEnglish(text: string, from: SupportedLanguage): string {
  if (from === "en") return text;

  const { sanitized, tokens } = extractProtectedTokens(text);
  let result = sanitized;

  const rules = from === "kn" ? KANNADA_TO_ENGLISH : HINDI_TO_ENGLISH;
  for (const [pattern, replacement] of rules) {
    result = result.replace(pattern, replacement);
  }

  return restoreProtectedTokens(result, tokens);
}

function translateFromEnglish(text: string, to: SupportedLanguage): string {
  if (to === "en") return text;

  // For demo, we prepend a language tag rather than full translation.
  // A production implementation would call a translation service adapter.
  const langLabel = to === "kn" ? "[ಕನ್ನಡ] " : "[हिंदी] ";
  return langLabel + text;
}

export interface TranslationResult {
  originalText: string;
  translatedText: string;
  fromLanguage: SupportedLanguage;
  toLanguage: SupportedLanguage;
  protectedTokensPreserved: boolean;
  requiresConfirmation: boolean;
  safetyKeywordsDetected: string[];
}

/**
 * Translate free text to English for processing, preserving protected values.
 */
export function translateToProcessingLanguage(
  text: string,
  fromLanguage: SupportedLanguage,
): TranslationResult {
  const translated = translateToEnglish(text, fromLanguage);

  const lowerTranslated = translated.toLowerCase();
  const detected = SAFETY_KEYWORDS_EN.filter((kw) => lowerTranslated.includes(kw));

  return {
    originalText: text,
    translatedText: translated,
    fromLanguage,
    toLanguage: "en",
    protectedTokensPreserved: true,
    requiresConfirmation: detected.length > 0,
    safetyKeywordsDetected: detected,
  };
}

/**
 * Translate a notification message from English to the user's preferred language.
 */
export function translateForUser(
  text: string,
  userLanguage: SupportedLanguage,
): string {
  return translateFromEnglish(text, userLanguage);
}

// ---------------------------------------------------------------------------
// Intent and category classification
// ---------------------------------------------------------------------------

export type DetectedIntent =
  | "MAINTENANCE_PLUMBING"
  | "MAINTENANCE_ELECTRICAL"
  | "MAINTENANCE_HOUSEKEEPING"
  | "MAINTENANCE_COMMON_AREA"
  | "COMPLAINT"
  | "SUGGESTION"
  | "GATE_PASS"
  | "AMENITY"
  | "UNKNOWN";

const INTENT_KEYWORDS: { intent: DetectedIntent; keywords: string[] }[] = [
  {
    intent: "MAINTENANCE_PLUMBING",
    keywords: ["leak", "leaking", "pipe", "water", "tap", "drain", "plumb", "overflow", "flush"],
  },
  {
    intent: "MAINTENANCE_ELECTRICAL",
    keywords: ["electric", "electricity", "light", "wiring", "fan", "switch", "socket", "power", "fuse"],
  },
  {
    intent: "MAINTENANCE_HOUSEKEEPING",
    keywords: ["clean", "cleaning", "sweep", "mop", "garbage", "trash", "dust", "housekeeping"],
  },
  {
    intent: "MAINTENANCE_COMMON_AREA",
    keywords: ["lobby", "corridor", "passage", "staircase", "lift", "elevator", "parking", "common"],
  },
  {
    intent: "GATE_PASS",
    keywords: ["visitor", "delivery", "cab", "guest", "entry", "gate pass", "pass"],
  },
  {
    intent: "COMPLAINT",
    keywords: ["complain", "complaint", "noise", "nuisance", "disturbance"],
  },
  {
    intent: "SUGGESTION",
    keywords: ["suggest", "suggestion", "idea", "improve", "recommendation"],
  },
  {
    intent: "AMENITY",
    keywords: ["amenity", "gym", "pool", "park", "clubhouse", "booking"],
  },
];

export function classifyIntent(englishText: string): DetectedIntent {
  const lower = englishText.toLowerCase();
  for (const { intent, keywords } of INTENT_KEYWORDS) {
    if (keywords.some((kw) => lower.includes(kw))) return intent;
  }
  return "UNKNOWN";
}

// ---------------------------------------------------------------------------
// Missing field detection
// ---------------------------------------------------------------------------

export interface MissingFieldInfo {
  field: string;
  questionEn: string;
  questionKn: string;
  questionHi: string;
}

const REQUIRED_FIELDS_FOR_MAINTENANCE: MissingFieldInfo[] = [
  {
    field: "location.unit",
    questionEn: "Which unit or flat number is affected?",
    questionKn: "ಯಾವ ಯೂನಿಟ್ ಅಥವಾ ಫ್ಲ್ಯಾಟ್ ಸಂಖ್ಯೆ ಪ್ರಭಾವಿತವಾಗಿದೆ?",
    questionHi: "कौन सा यूनिट या फ्लैट नंबर प्रभावित है?",
  },
  {
    field: "location.tower",
    questionEn: "Which tower or block is this in?",
    questionKn: "ಇದು ಯಾವ ಟವರ್ ಅಥವಾ ಬ್ಲಾಕ್‌ನಲ್ಲಿದೆ?",
    questionHi: "यह किस टावर या ब्लॉक में है?",
  },
  {
    field: "category",
    questionEn: "What type of work is needed? (plumbing, electrical, housekeeping, etc.)",
    questionKn: "ಯಾವ ರೀತಿಯ ಕೆಲಸ ಬೇಕು? (ಪ್ಲಂಬಿಂಗ್, ವಿದ್ಯುತ್, ಗೃಹಕೃತ್ಯ, ಇತ್ಯಾದಿ)",
    questionHi: "किस प्रकार का काम चाहिए? (प्लंबिंग, बिजली, हाउसकीपिंग, आदि)",
  },
];

export function detectMissingFields(params: {
  intent: DetectedIntent;
  hasUnit: boolean;
  hasTower: boolean;
  hasCategory: boolean;
}): MissingFieldInfo[] {
  const { intent, hasUnit, hasTower, hasCategory } = params;
  if (!intent.startsWith("MAINTENANCE")) return [];

  const missing: MissingFieldInfo[] = [];
  if (!hasCategory) missing.push(REQUIRED_FIELDS_FOR_MAINTENANCE[2]);
  if (!hasUnit) missing.push(REQUIRED_FIELDS_FOR_MAINTENANCE[0]);
  if (!hasTower) missing.push(REQUIRED_FIELDS_FOR_MAINTENANCE[1]);
  return missing;
}
