import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Authenticator, onAuthChange } from "@aws-blocks/blocks/ui";
import { authApi, api } from "aws-blocks";

// ---------------------------------------------------------------------------
// Types (mirrors domain schemas for UI consumption)
// ---------------------------------------------------------------------------
interface AuthUser { username: string }

interface Request {
  requestId: string; status: string; type: string; category?: string;
  originalMessage: string; workingDescription?: string; urgency: string;
  submittedForCommunityId: string; submittedByUserId: string;
  assignedWorkerId?: string; assignedProviderId?: string;
  requiresHumanReview: boolean; createdAt: string; updatedAt: string;
}

interface Assignment {
  assignmentId: string; requestId: string; workerId?: string;
  providerId?: string; status: string; offeredAt: string; timeoutAt: string;
}

interface Approval {
  approvalId: string; requestId: string; reason: string;
  amountInRupees?: number; status: string; createdAt: string;
}

interface GatePass {
  passId: string; type: string; visitorName?: string; vehicleNumber?: string;
  unitBeingVisited: string; validFrom: string; validUntil: string;
  revokedAt?: string; entryRecordedAt?: string;
}

interface DigestData {
  digestId: string; communityId: string; periodStart: string; periodEnd: string;
  totalRequests: number; resolvedRequests: number; escalatedRequests: number;
  openRequests: number; themes: string[];
  recurringIssues: { theme: string; count: number; recommendedAction?: string }[];
  generatedAt: string;
}

interface Profile {
  displayName: string; role: string; language: string;
  communities: { communityId: string; name: string }[];
}

interface AgentResponse {
  turnId: string; responseText: string; detectedIntent?: string;
  missingFields: { field: string; question: string }[];
  proposedCommand?: string; proposedPayload: Record<string, unknown>;
  requiresHumanApproval: boolean; readyToExecute: boolean;
  safetyKeywordsDetected: string[];
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------
const C = {
  blue: "#1a56db", blueDark: "#1241a8", blueLight: "#eff6ff",
  green: "#15803d", greenLight: "#f0fdf4",
  orange: "#c2410c", orangeLight: "#fff7ed",
  purple: "#7e22ce", purpleLight: "#fdf4ff",
  red: "#b91c1c", redLight: "#fef2f2",
  yellow: "#a16207", yellowLight: "#fefce8",
  gray: "#6b7280", grayLight: "#f9fafb", grayBorder: "#e5e7eb",
  text: "#111827", textMuted: "#6b7280",
  white: "#ffffff",
};

const STATUS_COLOURS: Record<string, { bg: string; text: string }> = {
  SUBMITTED:         { bg: C.blueLight,   text: C.blue },
  NEEDS_INFO:        { bg: C.yellowLight, text: C.yellow },
  VALIDATED:         { bg: C.greenLight,  text: C.green },
  OFFERED:           { bg: C.yellowLight, text: C.yellow },
  ASSIGNED:          { bg: C.orangeLight, text: C.orange },
  IN_PROGRESS:       { bg: C.purpleLight, text: C.purple },
  APPROVAL_PENDING:  { bg: C.yellowLight, text: C.yellow },
  EVIDENCE_SUBMITTED:{ bg: C.blueLight,   text: C.blue },
  RESOLVED:          { bg: C.greenLight,  text: C.green },
  REOPENED:          { bg: C.orangeLight, text: C.orange },
  UNFULFILLED:       { bg: C.redLight,    text: C.red },
  ESCALATED:         { bg: C.redLight,    text: C.red },
  EXPIRED:           { bg: C.grayLight,   text: C.gray },
  CANCELLED:         { bg: C.grayLight,   text: C.gray },
  REJECTED:          { bg: C.grayLight,   text: C.gray },
};

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------
function Shell({ children, title, user, onSignOut }: {
  children: ReactNode; title?: string; user?: AuthUser; onSignOut?: () => void;
}) {
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "1rem", fontFamily: "system-ui,sans-serif" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
        borderBottom: `1px solid ${C.grayBorder}`, paddingBottom: "0.75rem", marginBottom: "1.25rem" }}>
        <h1 style={{ fontSize: "1.2rem", fontWeight: 700, color: C.blue, margin: 0 }}>
          NeighborOps {title ? `— ${title}` : ""}
        </h1>
        {user && (
          <div style={{ display: "flex", gap: "0.6rem", alignItems: "center" }}>
            <span style={{ fontSize: "0.8rem", color: C.textMuted }}>{user.username}</span>
            <Btn size="xs" variant="outline" onClick={onSignOut}>Sign out</Btn>
          </div>
        )}
      </header>
      <main>{children}</main>
    </div>
  );
}

function Btn({ children, onClick, size = "sm", variant = "primary", disabled = false, type = "button" }: {
  children: ReactNode; onClick?: () => void;
  size?: "xs" | "sm" | "md"; variant?: "primary" | "outline" | "danger" | "ghost";
  disabled?: boolean; type?: "button" | "submit";
}) {
  const pad = size === "xs" ? "0.2rem 0.5rem" : size === "sm" ? "0.35rem 0.85rem" : "0.55rem 1.2rem";
  const fs = size === "xs" ? "0.72rem" : size === "sm" ? "0.82rem" : "0.9rem";
  const styles: Record<string, React.CSSProperties> = {
    primary: { background: C.blue, color: C.white, border: "none" },
    outline: { background: C.white, color: C.text, border: `1px solid ${C.grayBorder}` },
    danger:  { background: C.red,  color: C.white, border: "none" },
    ghost:   { background: "transparent", color: C.blue, border: "none" },
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      style={{ ...styles[variant], padding: pad, fontSize: fs, borderRadius: 6, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1 }}>
      {children}
    </button>
  );
}

function Badge({ status }: { status: string }) {
  const { bg, text } = STATUS_COLOURS[status] ?? { bg: C.grayLight, text: C.gray };
  return (
    <span style={{ background: bg, color: text, fontSize: "0.7rem", fontWeight: 600,
      padding: "0.15rem 0.55rem", borderRadius: 99, textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap" }}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function Card({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: C.white, border: `1px solid ${C.grayBorder}`, borderRadius: 8, padding: "1rem", ...style }}>
      {children}
    </div>
  );
}

function Alert({ msg, type = "error" }: { msg: string; type?: "error" | "info" | "success" }) {
  const colours = { error: { bg: C.redLight, text: C.red }, info: { bg: C.blueLight, text: C.blue }, success: { bg: C.greenLight, text: C.green } };
  const { bg, text } = colours[type];
  return (
    <p role="alert" style={{ background: bg, color: text, padding: "0.65rem 0.9rem", borderRadius: 6, fontSize: "0.85rem", marginBottom: "0.75rem" }}>
      {msg}
    </p>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section style={{ marginBottom: "2rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tabs({ tabs, active, onChange }: { tabs: string[]; active: string; onChange: (t: string) => void }) {
  return (
    <div style={{ display: "flex", gap: "0.25rem", borderBottom: `2px solid ${C.grayBorder}`, marginBottom: "1.25rem" }}>
      {tabs.map((t) => (
        <button key={t} onClick={() => onChange(t)}
          style={{ padding: "0.5rem 1rem", fontSize: "0.85rem", fontWeight: active === t ? 700 : 400,
            color: active === t ? C.blue : C.textMuted, background: "none", border: "none",
            borderBottom: active === t ? `2px solid ${C.blue}` : "none",
            cursor: "pointer", marginBottom: -2 }}>
          {t}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: "0.75rem" }}>
      <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: C.textMuted, marginBottom: "0.25rem" }}>{label}</label>
      {children}
    </div>
  );
}

function Input({ value, onChange, placeholder, type = "text", rows }: {
  value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; rows?: number;
}) {
  const style: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", padding: "0.45rem 0.65rem",
    border: `1px solid ${C.grayBorder}`, borderRadius: 6, fontSize: "0.85rem",
  };
  if (rows) {
    return <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder} style={style} />;
  }
  return <input type={type} value={value} onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder} style={style} />;
}

function Select({ value, onChange, options }: {
  value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", padding: "0.45rem 0.65rem", border: `1px solid ${C.grayBorder}`, borderRadius: 6, fontSize: "0.85rem" }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

// ---------------------------------------------------------------------------
// View: Submit new request
// ---------------------------------------------------------------------------
function SubmitRequestForm({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const [message, setMessage] = useState("");
  const [language, setLanguage] = useState<"en" | "kn" | "hi">(profile.language as "en" | "kn" | "hi");
  const [category, setCategory] = useState("PLUMBING");
  const [urgency, setUrgency] = useState("NORMAL");
  const [tower, setTower] = useState("");
  const [unit, setUnit] = useState("");
  const [communityId, setCommunityId] = useState(profile.communities[0]?.communityId ?? "");
  const [agentReply, setAgentReply] = useState<AgentResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const sessionId = useRef(`session-${Date.now()}`);

  const handleAgentCheck = async () => {
    if (!message.trim()) return;
    setSubmitting(true); setError("");
    try {
      const reply = await (api as any).processAgentMessage({
        sessionId: sessionId.current,
        inputText: message,
        inputLanguage: language,
        communityId,
      });
      setAgentReply(reply);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setSubmitting(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true); setError("");
    try {
      const result = await (api as any).createRequest({
        idempotencyKey: `req-${Date.now()}`,
        type: "MAINTENANCE",
        category,
        location: { communityId, tower: tower || undefined, unit: unit || undefined },
        originalMessage: message,
        originalLanguage: language,
        urgency,
      });
      setMessage(""); setTower(""); setUnit(""); setAgentReply(null);
      onDone();
      alert(`Request ${result.requestId} submitted — status: ${result.status}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setSubmitting(false); }
  };

  return (
    <form onSubmit={handleSubmit}>
      {error && <Alert msg={error} />}
      {agentReply && (
        <Card style={{ marginBottom: "1rem", background: C.blueLight, border: `1px solid ${C.blue}` }}>
          <p style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: "0.4rem" }}>🤖 NeighborOps Agent</p>
          <p style={{ fontSize: "0.85rem", whiteSpace: "pre-wrap" }}>{agentReply.responseText}</p>
          {agentReply.safetyKeywordsDetected.length > 0 && (
            <Alert msg={`⚠️ Safety keywords detected: ${agentReply.safetyKeywordsDetected.join(", ")}`} type="error" />
          )}
          {agentReply.detectedIntent && (
            <p style={{ fontSize: "0.75rem", color: C.textMuted }}>Detected: {agentReply.detectedIntent}</p>
          )}
        </Card>
      )}
      <Field label="Community">
        <Select value={communityId} onChange={setCommunityId}
          options={profile.communities.map((c) => ({ value: c.communityId, label: c.name }))} />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
        <Field label="Category">
          <Select value={category} onChange={setCategory} options={[
            { value: "PLUMBING", label: "Plumbing" },
            { value: "ELECTRICAL", label: "Electrical" },
            { value: "HOUSEKEEPING", label: "Housekeeping" },
            { value: "COMMON_AREA_INCIDENT", label: "Common Area" },
          ]} />
        </Field>
        <Field label="Urgency">
          <Select value={urgency} onChange={setUrgency} options={[
            { value: "NORMAL", label: "Normal" },
            { value: "URGENT", label: "Urgent" },
            { value: "EMERGENCY", label: "Emergency" },
          ]} />
        </Field>
        <Field label="Tower / Block (optional)">
          <Input value={tower} onChange={setTower} placeholder="e.g. B" />
        </Field>
        <Field label="Unit / Flat (optional)">
          <Input value={unit} onChange={setUnit} placeholder="e.g. 304" />
        </Field>
      </div>
      <Field label="Language">
        <Select value={language} onChange={(v) => setLanguage(v as "en" | "kn" | "hi")} options={[
          { value: "en", label: "English" },
          { value: "kn", label: "ಕನ್ನಡ (Kannada)" },
          { value: "hi", label: "हिंदी (Hindi)" },
        ]} />
      </Field>
      <Field label="Describe the issue">
        <Input value={message} onChange={setMessage} rows={4}
          placeholder="Describe the problem in your preferred language…" />
      </Field>
      <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.75rem" }}>
        <Btn type="button" variant="outline" onClick={() => void handleAgentCheck()} disabled={submitting || !message}>
          🤖 Ask Agent
        </Btn>
        <Btn type="submit" disabled={submitting || !message}>Submit Request</Btn>
        <Btn type="button" variant="ghost" onClick={onDone}>Cancel</Btn>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// EvidenceViewer — fetches evidence records for a request and shows
// download links. Used in the confirm/dispute flow.
// ---------------------------------------------------------------------------
function EvidenceViewer({ requestId }: { requestId: string }) {
  const [items, setItems] = useState<{ evidenceId: string; type: string; description?: string }[]>([]);

  useEffect(() => {
    (api as any).listEvidence(requestId)
      .then((rows: { evidenceId: string; type: string; description?: string }[]) => setItems(rows ?? []))
      .catch(() => { /* evidence may not load if role is restricted */ });
  }, [requestId]);

  if (items.length === 0) return null;

  return (
    <div style={{ width: "100%", marginBottom: "0.4rem" }}>
      {items.map((ev) => (
        <Btn key={ev.evidenceId} variant="ghost" size="xs"
          onClick={async () => {
            const r = await (api as any).getEvidenceDownloadToken(ev.evidenceId);
            window.open(r.downloadUrl, "_blank");
          }}>
          📷 View {ev.type} evidence{ev.description ? ` — ${ev.description}` : ""}
        </Btn>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// View: Request list with status
// ---------------------------------------------------------------------------
function RequestCard({ req, profile, onRefresh }: { req: Request; profile: Profile; onRefresh: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [showEscalate, setShowEscalate] = useState(false);
  const [escalateReason, setEscalateReason] = useState("");

  const act = async (fn: () => Promise<void>) => {
    setLoading(true); setError("");
    try { await fn(); onRefresh(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  };

  const canConfirm = req.status === "EVIDENCE_SUBMITTED" && req.submittedByUserId === profile.communities[0]?.communityId;
  const isOwnRequest = true; // simplified — API enforces real check

  return (
    <Card style={{ marginBottom: "0.6rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", cursor: "pointer" }}
        onClick={() => setExpanded((x) => !x)}>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.3rem" }}>
            <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>{req.category ?? req.type}</span>
            <Badge status={req.status} />
            {req.urgency !== "NORMAL" && (
              <span style={{ fontSize: "0.7rem", color: req.urgency === "EMERGENCY" ? C.red : C.orange, fontWeight: 700 }}>
                {req.urgency}
              </span>
            )}
          </div>
          <p style={{ fontSize: "0.82rem", color: C.textMuted, margin: 0 }}>
            {req.workingDescription ?? req.originalMessage}
          </p>
        </div>
        <span style={{ fontSize: "0.75rem", color: C.textMuted, marginLeft: "1rem", whiteSpace: "nowrap" }}>
          {new Date(req.createdAt).toLocaleDateString()}
        </span>
      </div>

      {expanded && (
        <div style={{ marginTop: "0.75rem", paddingTop: "0.75rem", borderTop: `1px solid ${C.grayBorder}` }}>
          {error && <Alert msg={error} />}
          <p style={{ fontSize: "0.78rem", color: C.textMuted, marginBottom: "0.5rem" }}>
            ID: {req.requestId} · Updated: {new Date(req.updatedAt).toLocaleString()}
          </p>
          {req.assignedWorkerId && (
            <p style={{ fontSize: "0.78rem", marginBottom: "0.5rem" }}>Worker: <code>{req.assignedWorkerId}</code></p>
          )}

          {/* Resident: confirm or dispute */}
          {req.status === "EVIDENCE_SUBMITTED" && (
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
              <EvidenceViewer requestId={req.requestId} />
              <Input value={feedback} onChange={setFeedback} placeholder="Optional feedback…" />
              <Btn onClick={() => act(() => (api as any).confirmResolution({ idempotencyKey: `conf-${Date.now()}`, requestId: req.requestId, feedback }))} disabled={loading}>
                ✅ Confirm done
              </Btn>
              <Input value={disputeReason} onChange={setDisputeReason} placeholder="Reason for dispute…" />
              <Btn variant="danger" onClick={() => act(() => (api as any).disputeResolution({ idempotencyKey: `disp-${Date.now()}`, requestId: req.requestId, reason: disputeReason || "Issue not resolved" }))} disabled={loading}>
                ❌ Dispute
              </Btn>
            </div>
          )}

          {/* Cancel */}
          {["SUBMITTED", "NEEDS_INFO", "VALIDATED", "OFFERED", "ASSIGNED", "UNFULFILLED"].includes(req.status) && (
            <>
              {showCancel ? (
                <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem" }}>
                  <Input value={cancelReason} onChange={setCancelReason} placeholder="Reason (optional)" />
                  <Btn variant="danger" onClick={() => act(() => (api as any).cancelRequest({ idempotencyKey: `cancel-${Date.now()}`, requestId: req.requestId, reason: cancelReason }))} disabled={loading}>
                    Confirm cancel
                  </Btn>
                  <Btn variant="ghost" onClick={() => setShowCancel(false)}>Back</Btn>
                </div>
              ) : (
                <Btn variant="outline" size="xs" onClick={() => setShowCancel(true)}>Cancel request</Btn>
              )}
            </>
          )}

          {/* Escalate */}
          {!["RESOLVED", "CANCELLED", "EXPIRED", "REJECTED", "ESCALATED"].includes(req.status) && (
            <>
              {showEscalate ? (
                <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                  <Input value={escalateReason} onChange={setEscalateReason} placeholder="Escalation reason…" />
                  <Btn variant="danger" size="xs" onClick={() => act(() => (api as any).escalateRequest({ idempotencyKey: `esc-${Date.now()}`, requestId: req.requestId, reason: escalateReason || "Escalated by resident" }))} disabled={loading || !escalateReason}>
                    Confirm escalate
                  </Btn>
                  <Btn variant="ghost" size="xs" onClick={() => setShowEscalate(false)}>Back</Btn>
                </div>
              ) : (
                <Btn variant="outline" size="xs" onClick={() => setShowEscalate(true)} style={{ marginTop: "0.3rem" } as any}>
                  Escalate
                </Btn>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function ResidentView({ profile, onRefresh }: { profile: Profile; onRefresh: () => void }) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [communityId] = useState(profile.communities[0]?.communityId ?? "");

  const load = useCallback(async () => {
    if (!communityId) return;
    setLoading(true); setError("");
    try {
      const rows = await (api as any).listRequests(communityId);
      setRequests(rows ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [communityId]);

  useEffect(() => { void load(); }, [load]);

  const handleDone = () => { setShowForm(false); void load(); };

  if (showForm) {
    return (
      <Section title="New Maintenance Request" action={<Btn variant="ghost" onClick={() => setShowForm(false)}>← Back</Btn>}>
        <SubmitRequestForm profile={profile} onDone={handleDone} />
      </Section>
    );
  }

  return (
    <Section title="My Requests" action={<Btn onClick={() => setShowForm(true)}>+ New Request</Btn>}>
      {error && <Alert msg={error} />}
      {loading && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>Loading…</p>}
      {!loading && requests.length === 0 && (
        <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No requests yet. Use "+ New Request" to submit one.</p>
      )}
      {requests.map((r) => <RequestCard key={r.requestId} req={r} profile={profile} onRefresh={() => void load()} />)}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// View: Worker inbox
// ---------------------------------------------------------------------------
function WorkerInbox({ profile, onRefresh }: { profile: Profile; onRefresh: () => void }) {
  const [inbox, setInbox] = useState<{ assignment: Assignment; request: Request }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeRequest, setActiveRequest] = useState<Request | null>(null);
  const [evidenceDesc, setEvidenceDesc] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [lastEvidenceId, setLastEvidenceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const rows = await (api as any).getWorkerInbox();
      setInbox(rows ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setError("");
    try { await fn(); void load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <Section title="Worker Inbox">
      {error && <Alert msg={error} />}
      {loading && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>Loading…</p>}
      {!loading && inbox.length === 0 && (
        <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No pending assignments.</p>
      )}
      {inbox.map(({ assignment, request: req }) => (
        <Card key={assignment.assignmentId} style={{ marginBottom: "0.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <div>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.25rem" }}>
                <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>{req.category ?? req.type}</span>
                <Badge status={assignment.status} />
              </div>
              <p style={{ fontSize: "0.82rem", color: C.textMuted, margin: 0 }}>
                {req.workingDescription ?? req.originalMessage}
              </p>
              <p style={{ fontSize: "0.75rem", color: C.textMuted, marginTop: "0.25rem" }}>
                Offer expires: {new Date(assignment.timeoutAt).toLocaleString()}
              </p>
            </div>
          </div>

          {assignment.status === "OFFERED" && (
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <Btn onClick={() => act(() => (api as any).respondToAssignment({
                idempotencyKey: `resp-${Date.now()}`, assignmentId: assignment.assignmentId, response: "ACCEPT" }))}>
                ✅ Accept
              </Btn>
              <Btn variant="outline" onClick={() => act(() => (api as any).respondToAssignment({
                idempotencyKey: `resp-${Date.now()}`, assignmentId: assignment.assignmentId,
                response: "REJECT", rejectionReason: "Cannot attend" }))}>
                ❌ Reject
              </Btn>
            </div>
          )}

          {assignment.status === "ACCEPTED" && req.status === "ASSIGNED" && (
            <Btn onClick={() => act(() => (api as any).beginWork(req.requestId))}>
              🔧 Start Work
            </Btn>
          )}

          {req.status === "IN_PROGRESS" && (
            <div style={{ marginTop: "0.5rem" }}>
              <Field label="Evidence photo / document">
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  style={{ fontSize: "0.82rem", marginBottom: "0.35rem", display: "block" }}
                />
                <Input value={evidenceDesc} onChange={setEvidenceDesc} placeholder="What was done?" />
              </Field>
              <Btn onClick={() => act(async () => {
                // 1. Get a pre-signed upload URL from the FileBucket.
                const slot = await (api as any).getEvidenceUploadToken(req.requestId);
                // 2. Upload the file bytes directly to the pre-signed URL.
                if (evidenceFile) {
                  await fetch(slot.uploadUrl, {
                    method: "PUT",
                    body: evidenceFile,
                    headers: { "Content-Type": evidenceFile.type || "application/octet-stream" },
                  });
                }
                // 3. Record the evidence metadata (storageKey links to the uploaded file).
                const result = await (api as any).submitEvidence({
                  idempotencyKey: `ev-${Date.now()}`,
                  requestId: req.requestId,
                  type: evidenceFile?.type.startsWith("image/") ? "PHOTO" : "DOCUMENT",
                  storageKey: slot.storageKey,
                  contentType: evidenceFile?.type || "application/octet-stream",
                  fileSizeBytes: evidenceFile?.size ?? 0,
                  description: evidenceDesc || "Work completed",
                });
                setLastEvidenceId(result.evidenceId);
                setEvidenceDesc("");
                setEvidenceFile(null);
              })} disabled={!evidenceFile && !evidenceDesc}>
                📎 Submit Evidence
              </Btn>

              {lastEvidenceId && (
                <Btn variant="ghost" size="xs" onClick={async () => {
                  const r = await (api as any).getEvidenceDownloadToken(lastEvidenceId);
                  window.open(r.downloadUrl, "_blank");
                }}>
                  🔗 View uploaded evidence
                </Btn>
              )}

              {/* Approval request */}
              <div style={{ marginTop: "0.5rem" }}>
                <Btn variant="outline" size="xs" onClick={() => act(() => (api as any).requestApproval({
                  idempotencyKey: `appr-${Date.now()}`,
                  requestId: req.requestId,
                  reason: "Replacement parts needed",
                  amountInRupees: 4500,
                }))}>
                  💰 Request Approval (₹4,500)
                </Btn>
              </div>
            </div>
          )}
        </Card>
      ))}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// View: Manager dashboard (exceptions, approvals, routing)
// ---------------------------------------------------------------------------
function ManagerView({ profile, onRefresh }: { profile: Profile; onRefresh: () => void }) {
  const [tab, setTab] = useState("Requests");
  const [requests, setRequests] = useState<Request[]>([]);
  const [approvalItems, setApprovalItems] = useState<{ approval: Approval; request?: Request }[]>([]);
  const [providers, setProviders] = useState<unknown[]>([]);
  const [digests, setDigests] = useState<DigestData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const communityId = profile.communities[0]?.communityId ?? "";

  const loadTab = useCallback(async (t: string) => {
    setLoading(true); setError("");
    try {
      if (t === "Requests") {
        const rows = await (api as any).listRequests(communityId);
        setRequests(rows ?? []);
      }
      if (t === "Approvals") {
        const rows = await (api as any).listPendingApprovals();
        setApprovalItems(rows ?? []);
      }
      if (t === "Providers") {
        const rows = await (api as any).listEligibleProviders(communityId, "PLUMBING");
        setProviders(rows ?? []);
      }
      if (t === "Digest") {
        const rows = await (api as any).listDigests(communityId);
        setDigests(rows ?? []);
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [communityId]);

  useEffect(() => { void loadTab(tab); }, [tab, loadTab]);

  const act = async (fn: () => Promise<void>) => {
    setError("");
    try { await fn(); void loadTab(tab); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <>
      <Tabs tabs={["Requests", "Approvals", "Providers", "Digest"]} active={tab} onChange={(t) => { setTab(t); }} />
      {error && <Alert msg={error} />}
      {loading && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>Loading…</p>}

      {/* Requests tab */}
      {tab === "Requests" && !loading && (
        <>
          {requests.length === 0 && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No requests.</p>}
          {requests.map((req) => (
            <Card key={req.requestId} style={{ marginBottom: "0.6rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.25rem" }}>
                    <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>{req.category ?? req.type}</span>
                    <Badge status={req.status} />
                  </div>
                  <p style={{ fontSize: "0.8rem", color: C.textMuted, margin: 0 }}>{req.workingDescription ?? req.originalMessage}</p>
                  <p style={{ fontSize: "0.72rem", color: C.textMuted }}>{req.requestId}</p>
                </div>
                <div style={{ display: "flex", gap: "0.4rem", flexDirection: "column", alignItems: "flex-end" }}>
                  {req.status === "SUBMITTED" && (
                    <Btn size="xs" onClick={() => act(() => (api as any).validateRequest(req.requestId))}>Validate</Btn>
                  )}
                  {["VALIDATED", "REOPENED"].includes(req.status) && (
                    <Btn size="xs" onClick={() => act(() => (api as any).autoRouteRequest(req.requestId))}>
                      🔀 Auto-route
                    </Btn>
                  )}
                  {req.status === "UNFULFILLED" && (
                    <Btn size="xs" variant="outline" onClick={() => act(() => (api as any).autoRouteRequest(req.requestId))}>
                      🔄 Retry
                    </Btn>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </>
      )}

      {/* Approvals tab */}
      {tab === "Approvals" && !loading && (
        <>
          {approvalItems.length === 0 && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No pending approvals.</p>}
          {approvalItems.map(({ approval, request: req }) => (
            <Card key={approval.approvalId} style={{ marginBottom: "0.6rem" }}>
              <p style={{ fontWeight: 600, fontSize: "0.88rem", marginBottom: "0.25rem" }}>
                Approval required — {req?.category ?? "Request"} <Badge status={approval.status} />
              </p>
              <p style={{ fontSize: "0.82rem", marginBottom: "0.25rem" }}>{approval.reason}</p>
              {approval.amountInRupees !== undefined && (
                <p style={{ fontSize: "0.88rem", fontWeight: 700, color: C.orange }}>₹{approval.amountInRupees}</p>
              )}
              <p style={{ fontSize: "0.72rem", color: C.textMuted }}>Request: {approval.requestId}</p>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                <Btn onClick={() => act(() => (api as any).decideApproval({
                  idempotencyKey: `dec-${Date.now()}`, approvalId: approval.approvalId, decision: "APPROVE" }))}>
                  ✅ Approve
                </Btn>
                <Btn variant="danger" onClick={() => act(() => (api as any).decideApproval({
                  idempotencyKey: `dec-${Date.now()}`, approvalId: approval.approvalId, decision: "REJECT",
                  notes: "Budget exceeded" }))}>
                  ❌ Reject
                </Btn>
              </div>
            </Card>
          ))}
        </>
      )}

      {/* Providers tab */}
      {tab === "Providers" && !loading && (
        <>
          <p style={{ fontSize: "0.82rem", color: C.textMuted, marginBottom: "0.75rem" }}>
            Eligible approved providers for PLUMBING in this community:
          </p>
          {(providers as any[]).map((p: any) => (
            <Card key={p.providerId} style={{ marginBottom: "0.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <div>
                  <p style={{ fontWeight: 600, fontSize: "0.88rem", margin: 0 }}>{p.name}</p>
                  <p style={{ fontSize: "0.78rem", color: C.textMuted }}>{p.phone} · {p.serviceArea}</p>
                  <p style={{ fontSize: "0.72rem", color: C.textMuted }}>{p.source} · {p.completedJobCount} jobs</p>
                </div>
                <Badge status={p.status} />
              </div>
            </Card>
          ))}
          {providers.length === 0 && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No eligible providers.</p>}
        </>
      )}

      {/* Digest tab */}
      {tab === "Digest" && !loading && (
        <>
          <div style={{ marginBottom: "0.75rem" }}>
            <Btn onClick={() => act(() => (api as any).generateDigest(communityId, 7))}>
              📊 Generate Weekly Digest
            </Btn>
          </div>
          {digests.length === 0 && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No digests yet.</p>}
          {digests.map((d) => (
            <Card key={d.digestId} style={{ marginBottom: "0.75rem" }}>
              <p style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: "0.4rem" }}>
                Weekly Digest — {new Date(d.periodStart).toLocaleDateString()} to {new Date(d.periodEnd).toLocaleDateString()}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "0.5rem", marginBottom: "0.75rem" }}>
                {[
                  { label: "Total", value: d.totalRequests },
                  { label: "Resolved", value: d.resolvedRequests },
                  { label: "Escalated", value: d.escalatedRequests },
                  { label: "Open", value: d.openRequests },
                ].map(({ label, value }) => (
                  <div key={label} style={{ textAlign: "center", padding: "0.5rem", background: C.grayLight, borderRadius: 6 }}>
                    <p style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0 }}>{value}</p>
                    <p style={{ fontSize: "0.72rem", color: C.textMuted, margin: 0 }}>{label}</p>
                  </div>
                ))}
              </div>
              {d.recurringIssues.length > 0 && (
                <>
                  <p style={{ fontWeight: 600, fontSize: "0.82rem", marginBottom: "0.4rem" }}>Recurring Issues:</p>
                  {d.recurringIssues.map((issue, i) => (
                    <div key={i} style={{ padding: "0.4rem 0.6rem", background: C.redLight, borderRadius: 6, marginBottom: "0.3rem" }}>
                      <p style={{ fontWeight: 600, fontSize: "0.82rem", margin: 0 }}>{issue.theme} ({issue.count}×)</p>
                      {issue.recommendedAction && (
                        <p style={{ fontSize: "0.78rem", color: C.textMuted, margin: 0 }}>{issue.recommendedAction}</p>
                      )}
                    </div>
                  ))}
                </>
              )}
              <p style={{ fontSize: "0.72rem", color: C.textMuted, marginTop: "0.4rem" }}>
                Generated: {new Date(d.generatedAt).toLocaleString()}
              </p>
            </Card>
          ))}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// View: Gate pass management
// ---------------------------------------------------------------------------
function GatePassView({ profile }: { profile: Profile }) {
  const [passes, setPasses] = useState<GatePass[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [visitorName, setVisitorName] = useState("");
  const [unit, setUnit] = useState("");
  const [purpose, setPurpose] = useState("");
  const [validHours, setValidHours] = useState("4");
  const communityId = profile.communities[0]?.communityId ?? "";

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const rows = await (api as any).listGatePasses(communityId);
      setPasses(rows ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [communityId]);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setError("");
    try { await fn(); void load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date();
    const validUntil = new Date(now.getTime() + Number(validHours) * 3600_000);
    await act(() => (api as any).createGatePass({
      idempotencyKey: `gp-${Date.now()}`,
      communityId,
      type: "VISITOR",
      visitorName,
      purposeDescription: purpose,
      unitBeingVisited: unit,
      validFrom: now.toISOString(),
      validUntil: validUntil.toISOString(),
      singleEntry: true,
    }));
    setShowForm(false); setVisitorName(""); setUnit(""); setPurpose("");
  };

  return (
    <Section title="Gate Passes" action={<Btn onClick={() => setShowForm(!showForm)}>
      {showForm ? "Cancel" : "+ New Pass"}
    </Btn>}>
      {error && <Alert msg={error} />}
      {showForm && (
        <Card style={{ marginBottom: "1rem" }}>
          <form onSubmit={(e) => void handleCreate(e)}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <Field label="Visitor Name">
                <Input value={visitorName} onChange={setVisitorName} placeholder="e.g. Ravi Plumber" />
              </Field>
              <Field label="Unit being visited">
                <Input value={unit} onChange={setUnit} placeholder="e.g. B-304" />
              </Field>
              <Field label="Purpose">
                <Input value={purpose} onChange={setPurpose} placeholder="e.g. Plumbing repair" />
              </Field>
              <Field label="Valid for (hours)">
                <Input value={validHours} onChange={setValidHours} type="number" />
              </Field>
            </div>
            <Btn type="submit" disabled={!visitorName || !unit}>Create Gate Pass</Btn>
          </form>
        </Card>
      )}
      {loading && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>Loading…</p>}
      {!loading && passes.length === 0 && <p style={{ color: C.textMuted, fontSize: "0.9rem" }}>No gate passes.</p>}
      {passes.map((p) => (
        <Card key={p.passId} style={{ marginBottom: "0.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div>
              <p style={{ fontWeight: 600, fontSize: "0.88rem", margin: 0 }}>
                {p.visitorName ?? "Visitor"} → Unit {p.unitBeingVisited}
              </p>
              <p style={{ fontSize: "0.78rem", color: C.textMuted }}>
                Valid: {new Date(p.validFrom).toLocaleTimeString()} – {new Date(p.validUntil).toLocaleTimeString()}
                {p.entryRecordedAt ? " · Entry recorded" : ""}
              </p>
            </div>
            <div style={{ display: "flex", gap: "0.4rem" }}>
              {!p.revokedAt && !p.entryRecordedAt && (
                <>
                  <Btn size="xs" onClick={() => act(() => (api as any).recordGateEntry({
                    idempotencyKey: `entry-${Date.now()}`, passId: p.passId, action: "ENTRY" }))}>
                    Entry
                  </Btn>
                  <Btn size="xs" variant="danger" onClick={() => act(() => (api as any).revokeGatePass({
                    idempotencyKey: `rev-${Date.now()}`, passId: p.passId }))}>
                    Revoke
                  </Btn>
                </>
              )}
              {p.revokedAt && <span style={{ fontSize: "0.72rem", color: C.gray }}>Revoked</span>}
            </div>
          </div>
        </Card>
      ))}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Role-based dashboard
// ---------------------------------------------------------------------------
function Dashboard({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState("Requests");
  const [error, setError] = useState("");

  useEffect(() => {
    (api as any).getMyProfile()
      .then((p: Profile) => {
        setProfile(p);
        // Default tab per role
        if (["WORKER"].includes(p.role)) setTab("Inbox");
        else if (["AMC_MANAGER", "ASSOCIATION_REVIEWER", "PLATFORM_ADMIN"].includes(p.role)) setTab("Requests");
        else setTab("Requests");
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <Shell user={user} onSignOut={onSignOut}>
        <Alert msg={error} />
        <p style={{ fontSize: "0.85rem", color: C.textMuted }}>
          If your account isn't set up yet, run <code>npm run setup:local</code> and sign in with a provisioned account.
        </p>
      </Shell>
    );
  }

  if (!profile) {
    return <Shell user={user} onSignOut={onSignOut}><p style={{ color: C.textMuted }}>Loading profile…</p></Shell>;
  }

  const isManager = ["AMC_MANAGER", "ASSOCIATION_REVIEWER", "PLATFORM_ADMIN"].includes(profile.role);
  const isWorker = profile.role === "WORKER";
  const isResident = ["RESIDENT", "TRUSTED_DELEGATE"].includes(profile.role);
  const isGuard = profile.role === "SECURITY_GUARD";

  const availableTabs = isManager
    ? ["Requests", "Inbox", "Gate Passes"]
    : isWorker
    ? ["Inbox", "Gate Passes"]
    : isGuard
    ? ["Gate Passes"]
    : ["Requests", "Gate Passes"];

  return (
    <Shell user={user} onSignOut={onSignOut}
      title={`${profile.displayName} (${profile.role.replace(/_/g, " ")})`}>
      {profile.communities.length > 0 && (
        <p style={{ fontSize: "0.78rem", color: C.textMuted, marginBottom: "0.75rem" }}>
          Community: {profile.communities.map((c) => c.name).join(", ")}
        </p>
      )}
      <Tabs tabs={availableTabs} active={tab} onChange={setTab} />

      {tab === "Requests" && isResident && (
        <ResidentView profile={profile} onRefresh={() => {}} />
      )}
      {tab === "Requests" && isManager && (
        <ManagerView profile={profile} onRefresh={() => {}} />
      )}
      {tab === "Inbox" && (isWorker || isManager) && (
        <WorkerInbox profile={profile} onRefresh={() => {}} />
      )}
      {tab === "Gate Passes" && (
        <GatePassView profile={profile} />
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Auth gate
// ---------------------------------------------------------------------------
function BlocksAuthenticator() {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const el = Authenticator(authApi);
    host.replaceChildren(el);
    return () => { host.replaceChildren(); };
  }, []);
  return <div id="blocks-auth-container" ref={hostRef} />;
}

function SignInGate() {
  return (
    <Shell>
      <div style={{ maxWidth: 400, margin: "2rem auto", background: C.white, border: `1px solid ${C.grayBorder}`, borderRadius: 12, padding: "2rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "1.25rem", textAlign: "center" }}>
          Sign in to NeighborOps
        </h2>
        <BlocksAuthenticator />
        <p style={{ fontSize: "0.75rem", color: C.textMuted, marginTop: "1rem", textAlign: "center" }}>
          Demo accounts: priya.sharma / ravi.kumar / suresh.plumber / amc.manager<br />
          (password: <code>neighborops2026</code>)
        </p>
      </div>
    </Shell>
  );
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    return onAuthChange(authApi, (u) => {
      setUser(u ? { username: u.username } : null);
    });
  }, []);

  const handleSignOut = () => {
    void authApi.setAuthState({ action: "signOut" });
  };

  if (!user) return <SignInGate />;
  return <Dashboard user={user} onSignOut={handleSignOut} />;
}
