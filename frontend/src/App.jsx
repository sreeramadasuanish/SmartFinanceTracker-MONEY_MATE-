import React, { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes
} from "react-router-dom";

import { AccountElements } from "./AccountElements";
import { WorkspaceProvider, useWorkspace } from "./context";
import { WorkspaceLayout } from "./components/Layout";
import { finance } from "./services/finance";
import {
  request,
  loadCsrfToken,
  resetCsrfToken,
  setRequestAuthenticated
} from "./services/api";

import { Dashboard } from "./pages/Dashboard";
import { UploadPage } from "./pages/Upload";
import { TransactionPage } from "./pages/Transactions";
import { Insights } from "./pages/Insights";
import { Budgets } from "./pages/Budgets";

function QueueCount({ ready }) {
  const { revision, setReviewCount } = useWorkspace();

  useEffect(() => {
    if (!ready) {
      setReviewCount(0);
      return;
    }

    let current = true;

    finance.review().then(
        rows => {
          if (current) setReviewCount(rows.length);
        },
        () => {}
    );

    return () => {
      current = false;
    };
  }, [ready, revision, setReviewCount]);

  return null;
}

function Workspace({ user, onLogout }) {
  const [profileOpen, setProfileOpen] = useState(false);

  return (
      <WorkspaceLayout
          ready={true}
          user={user}
          profileOpen={profileOpen}
          setProfileOpen={setProfileOpen}
          onLogout={onLogout}
      >
        <QueueCount ready={true} />

        <Routes>
          <Route path="/home" element={<Dashboard />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/review" element={<TransactionPage review />} />
          <Route path="/history" element={<TransactionPage />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </WorkspaceLayout>
  );
}

function Application() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const { notify } = useWorkspace();

  useEffect(() => {
    let active = true;

    async function initializeSession() {
      try {
        await loadCsrfToken();

        const currentUser = await request("/auth/me");

        if (active) {
          setRequestAuthenticated(true);
          setUser(currentUser);
        }
      } catch (error) {
        setRequestAuthenticated(false);

        if (
            active &&
            !/HTTP 401|Sign in to continue/i.test(error.message)
        ) {
          setAuthError(error.message);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    initializeSession();

    return () => {
      active = false;
    };
  }, []);

  const handleAuthSubmit = useCallback(async credentials => {
    setAuthLoading(true);
    setAuthError("");

    try {
      await loadCsrfToken();

      const payload = {
        email: credentials.email,
        password: credentials.password
      };

      if (authMode === "register") {
        payload.name = credentials.name;
      }

      const authenticatedUser = await request(
          `/auth/${authMode === "register" ? "register" : "login"}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
          }
      );

      resetCsrfToken();
      await loadCsrfToken();

      setRequestAuthenticated(true);
      setUser(authenticatedUser);
      setAuthError("");
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  }, [authMode]);

  const handleLogout = useCallback(async () => {
    try {
      await request("/auth/logout", {
        method: "POST"
      });

      resetCsrfToken();
      setRequestAuthenticated(false);
      setUser(null);
      setAuthMode("login");
      setAuthError("");
    } catch (error) {
      notify(`Sign out failed: ${error.message}`, true);
    }
  }, [notify]);

  if (checkingSession) {
    return (
        <main className="auth-screen">
          <p className="loading-state" role="status">
            Checking your session...
          </p>
        </main>
    );
  }

  if (!user) {
    return (
        <AccountElements
            mode={authMode}
            setMode={mode => {
              setAuthMode(mode);
              setAuthError("");
            }}
            onSubmit={handleAuthSubmit}
            loading={authLoading}
            error={authError}
        />
    );
  }

  return <Workspace user={user} onLogout={handleLogout} />;
}

export default function App() {
  return (
      <BrowserRouter>
        <WorkspaceProvider>
          <Application />
        </WorkspaceProvider>
      </BrowserRouter>
  );
}
