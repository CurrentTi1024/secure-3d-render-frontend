import { type ReactNode, useState } from "react";
import { postWorkshop } from "../shared/stage-http";
import "./fixture-identity.css";

declare global {
  interface Window {
    workshopDeployment?: Readonly<{
      fixtureMode: boolean;
      promptCheckTimeoutSeconds?: number;
      imageCadBrowserApiKey?: string;
      development?: boolean;
      authMode?: "proxy" | "token";
    }>;
  }
}

/**
 * Explicit local synthetic test sign-in. Never accept or issue a real SSO
 * credential, never create an identity or role, never persist the token.
 */
export function FixtureIdentityGate({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState(
    window.workshopDeployment?.authMode === "proxy" ||
      !!window.workshopIdentity ||
      window.workshopDeployment?.fixtureMode !== true,
  );
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (accepted) return <>{children}</>;
  return (
    <main
      className="registration-preview fixture-identity"
      data-testid="fixture-identity-gate"
    >
      <h1>Local workshop test</h1>
      <p>
        Synthetic test identity only. Use the test token supplied separately by
        the operator. Never enter a company account or real credentials.
        Non-HTTPS traffic is not encrypted; use this only on a trusted test LAN.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || token.length < 32 || token.length > 512) return;
          setBusy(true);
          setFailed(false);
          const candidate = token;
          setToken("");
          // Only the configured test backend can decide whether identity is valid.
          window.workshopIdentity = { getToken: () => candidate };
          try {
            await postWorkshop("access/context", {});
            setAccepted(true);
          } catch {
            delete window.workshopIdentity;
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="workshop-test-token">Synthetic test token</label>
        <input
          id="workshop-test-token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(event) => setToken(event.target.value)}
          maxLength={512}
          minLength={32}
          required
          disabled={busy}
        />
        <button type="submit" disabled={busy || token.length < 32}>
          {busy ? "Checking..." : "Enter test workshop"}
        </button>
        {failed && <p role="alert">Test identity not accepted.</p>}
      </form>
    </main>
  );
}
