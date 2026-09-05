import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Authenticator, onAuthChange } from "@aws-blocks/blocks/ui";
import { authApi, api } from "aws-blocks";

interface AuthUser {
  username: string;
}

interface Request {
  requestId: string;
  status: string;
  type: string;
  category?: string;
  originalMessage: string;
  submittedForCommunityId: string;
  createdAt: string;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "1.5rem 1rem" }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "2rem",
          paddingBottom: "1rem",
          borderBottom: "1px solid #e5e7eb",
        }}
      >
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#1a56db" }}>
          NeighborOps
        </h1>
      </header>

      <main>{children}</main>
    </div>
  );
}

function Dashboard({ user }: { user: AuthUser }) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setStatus("loading");
    setErrorMsg("");

    try {
      // Community selection will be implemented in Task 2.
      const rows = await (api as any).listRequests(
        "community-maple-heights",
      );

      setRequests(rows ?? []);
      setStatus("idle");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSignOut = async () => {
    await authApi.setAuthState({ action: "signOut" });
  };

  return (
    <Shell>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: "1.25rem",
        }}
      >
        <h2 style={{ fontSize: "1.1rem", fontWeight: 600 }}>
          Maintenance Requests
        </h2>

        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <span style={{ fontSize: "0.85rem", color: "#6b7280" }}>
            {user.username}
          </span>

          <button
            onClick={() => void handleSignOut()}
            style={{
              fontSize: "0.8rem",
              padding: "0.25rem 0.75rem",
              border: "1px solid #d1d5db",
              borderRadius: 6,
              background: "white",
              cursor: "pointer",
            }}
          >
            Sign out
          </button>
        </div>
      </div>

      {status === "loading" && (
        <p style={{ color: "#6b7280", fontSize: "0.9rem" }}>Loading…</p>
      )}

      {status === "error" && (
        <p
          role="alert"
          style={{
            color: "#b91c1c",
            background: "#fef2f2",
            padding: "0.75rem",
            borderRadius: 6,
            fontSize: "0.9rem",
          }}
        >
          {errorMsg}
        </p>
      )}

      {status === "idle" && requests.length === 0 && (
        <p style={{ color: "#6b7280", fontSize: "0.9rem" }}>
          No requests yet. Requests submitted by residents will appear here.
        </p>
      )}

      {requests.length > 0 && (
        <ul
          style={{
            listStyle: "none",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
          }}
        >
          {requests.map((request) => (
            <li
              key={request.requestId}
              style={{
                background: "white",
                border: "1px solid #e5e7eb",
                borderRadius: 8,
                padding: "1rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: "0.4rem",
                }}
              >
                <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                  {request.category ?? request.type}
                </span>

                <StatusBadge status={request.status} />
              </div>

              <p style={{ fontSize: "0.85rem", color: "#374151" }}>
                {request.originalMessage}
              </p>

              <p
                style={{
                  fontSize: "0.75rem",
                  color: "#9ca3af",
                  marginTop: "0.4rem",
                }}
              >
                {new Date(request.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colours: Record<string, { bg: string; text: string }> = {
    SUBMITTED: { bg: "#eff6ff", text: "#1d4ed8" },
    VALIDATED: { bg: "#f0fdf4", text: "#15803d" },
    OFFERED: { bg: "#fefce8", text: "#a16207" },
    ASSIGNED: { bg: "#fff7ed", text: "#c2410c" },
    IN_PROGRESS: { bg: "#fdf4ff", text: "#7e22ce" },
    RESOLVED: { bg: "#f0fdf4", text: "#166534" },
    CANCELLED: { bg: "#f9fafb", text: "#6b7280" },
    ESCALATED: { bg: "#fff1f2", text: "#be123c" },
  };

  const { bg, text } = colours[status] ?? {
    bg: "#f3f4f6",
    text: "#374151",
  };

  return (
    <span
      style={{
        background: bg,
        color: text,
        fontSize: "0.72rem",
        fontWeight: 600,
        padding: "0.15rem 0.6rem",
        borderRadius: 99,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
      }}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

/**
 * AWS Blocks Authenticator returns an HTMLElement rather than React JSX.
 * Mount it through a ref instead of placing it directly inside JSX.
 */
function BlocksAuthenticator() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;

    if (!host) {
      return;
    }

    const authenticatorElement = Authenticator(authApi);
    host.replaceChildren(authenticatorElement);

    return () => {
      host.replaceChildren();
    };
  }, []);

  return <div id="blocks-auth-container" ref={hostRef} />;
}

function SignInGate() {
  return (
    <Shell>
      <div
        style={{
          maxWidth: 400,
          margin: "0 auto",
          background: "white",
          border: "1px solid #e5e7eb",
          borderRadius: 12,
          padding: "2rem",
        }}
      >
        <h2
          style={{
            fontSize: "1.1rem",
            fontWeight: 600,
            marginBottom: "1.5rem",
            textAlign: "center",
          }}
        >
          Sign in to NeighborOps
        </h2>

        <BlocksAuthenticator />
      </div>
    </Shell>
  );
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    return onAuthChange(authApi, (authenticatedUser) => {
      setUser(
        authenticatedUser
          ? { username: authenticatedUser.username }
          : null,
      );
    });
  }, []);

  if (!user) {
    return <SignInGate />;
  }

  return <Dashboard user={user} />;
}