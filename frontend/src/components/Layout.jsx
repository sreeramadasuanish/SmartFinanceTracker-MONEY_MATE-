import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  House,
  Upload,
  CircleCheck,
  List,
  ChartNoAxesCombined,
  WalletCards,
  Settings,
  PanelLeftClose,
  Menu
} from "lucide-react";

import { useWorkspace } from "../context";
import { Dialog } from "./Common";

export const destinations = [
  ["home", "nav-home", House],
  ["upload", "nav-upload", Upload],
  ["review", "nav-review", CircleCheck],
  ["history", "nav-history", List],
  ["insights", "nav-insights", ChartNoAxesCombined],
  ["budgets", "nav-budgets", WalletCards]
];

export function BrandMark() {
  return (
      <svg
          className="brand-logo"
          width="36"
          height="36"
          viewBox="0 0 40 40"
          aria-hidden="true"
      >
        <rect width="40" height="40" rx="12" fill="var(--primary)" />
        <path
            d="M9 27c5 0 6-9 11-9s5 5 11-6"
            fill="none"
            stroke="var(--on-primary)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="31" cy="12" r="3.6" fill="var(--accent)" />
      </svg>
  );
}

function SettingsDialog({ close, reading, setReading }) {
  const { preferences: p, setPreferences } = useWorkspace();

  const update = (key, value) => {
    setPreferences(old => ({ ...old, [key]: value }));
  };

  return (
      <Dialog title="Accessibility and language" onClose={close}>
        <div className="settings-form">
          <p className="page-subtitle">
            Choose how SmartFinanceTracker looks and reads in this browser.
          </p>

          <label>
            Language
            <select
                value={p.language}
                onChange={e => update("language", e.target.value)}
            >
              {Object.entries({
                en: "English",
                hi: "हिन्दी",
                mr: "मराठी",
                kn: "ಕನ್ನಡ",
                te: "తెలుగు"
              }).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
              ))}
            </select>
          </label>

          <fieldset className="settings-fieldset">
            <legend>Display options</legend>

            {[
              ["contrast", "High contrast", "Use stronger colors and borders."],
              ["simple", "Simple mode", "Emphasize key information."]
            ].map(([key, label, help]) => (
                <label className="setting-toggle" key={key}>
              <span>
                <strong>{label}</strong>
                <small>{help}</small>
              </span>
                  <input
                      type="checkbox"
                      checked={p[key]}
                      onChange={e => update(key, e.target.checked)}
                  />
                </label>
            ))}

            <div className="font-size-control">
              <strong>Text size · {p.size}%</strong>

              <div className="font-size-buttons">
                <button
                    className="button button-secondary"
                    onClick={() => update("size", Math.max(100, p.size - 10))}
                >
                  A−
                </button>

                <button
                    className="button button-secondary"
                    onClick={() => update("size", Math.min(150, p.size + 10))}
                >
                  A+
                </button>

                <button
                    className="text-link"
                    onClick={() => update("size", 100)}
                >
                  Reset
                </button>
              </div>
            </div>

            <label className="setting-toggle">
            <span>
              <strong>Read aloud</strong>
              <small>Select page text to hear it spoken.</small>
            </span>
              <input
                  type="checkbox"
                  checked={reading}
                  onChange={e => setReading(e.target.checked)}
              />
            </label>
          </fieldset>

          <p className="settings-note">
            Your choices are saved only in this browser.
          </p>
        </div>
      </Dialog>
  );
}

function ProfileDialog({ user, close, onLogout }) {
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
      <Dialog title="Your account" onClose={close}>
        <div className="settings-form">
          <p className="page-subtitle">
            Signed in account details.
          </p>

          <label>
            Name
            <input type="text" value={user.name} readOnly />
          </label>

          <label>
            Email
            <input type="email" value={user.email} readOnly />
          </label>

          <div className="profile-dialog-actions">
            <button
                className="button button-secondary"
                type="button"
                onClick={close}
            >
              Close
            </button>

            <button
                className="button button-primary button-danger"
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
            >
              {loggingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </Dialog>
  );
}

export function WorkspaceLayout({
                                  children,
                                  ready,
                                  user,
                                  profileOpen,
                                  setProfileOpen,
                                  onLogout
                                }) {
  const { t, notice, reviewCount } = useWorkspace();

  const location = useLocation();

  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [settings, setSettings] = useState(false);
  const [reading, setReading] = useState(false);

  const section =
      destinations.find(([path]) => location.pathname === "/" + path) ||
      destinations[0];

  const avatar = user?.name?.trim().charAt(0).toUpperCase() || "?";

  useEffect(() => {
    setMenu(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!reading) return;

    const read = event => {
      if (event.target.closest("dialog")) return;

      const text = event.target.innerText?.trim();

      if (text && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(
            new SpeechSynthesisUtterance(text)
        );
      }
    };

    document.addEventListener("click", read);

    return () => {
      document.removeEventListener("click", read);
      window.speechSynthesis?.cancel();
    };
  }, [reading]);

  useEffect(() => {
    const key = event => {
      if (event.key === "Escape") {
        setMenu(false);
      }
    };

    window.addEventListener("keydown", key);

    return () => {
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
      <div
          id="app-shell"
          className={
              "app-shell" +
              (menu ? " nav-open" : "") +
              (collapsed ? " sidebar-collapsed" : "")
          }
      >
        {menu && (
            <button
                className="nav-backdrop"
                aria-label="Close navigation"
                onClick={() => setMenu(false)}
            />
        )}

        <aside className="sidebar" aria-label="Main navigation">
          <button
              className="sidebar-collapse"
              aria-label="Toggle sidebar"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeftClose size={19} />
          </button>

          <NavLink
              className="brand"
              to="/home"
              onClick={() => setMenu(false)}
          >
            <BrandMark />
            <span className="brand-name">Smart Finance Tracker</span>
          </NavLink>

          <p className="nav-caption">{t("nav-caption")}</p>

          <nav className="primary-nav">
            {destinations.map(([path, label, Icon]) => (
                <NavLink
                    key={path}
                    to={"/" + path}
                    title={t(label)}
                    className={({ isActive }) =>
                        "nav-link" + (isActive ? " is-active" : "")
                    }
                    onClick={() => setMenu(false)}
                >
                  <Icon className="nav-icon" size={20} strokeWidth={1.8} />
                  <span>{t(label)}</span>

                  {path === "review" && reviewCount > 0 && (
                      <span className="nav-count">{reviewCount}</span>
                  )}
                </NavLink>
            ))}
          </nav>

          <div className="sidebar-footer">
            <button
                className="sidebar-profile"
                onClick={() => setProfileOpen(true)}
                aria-label="Your profile"
            >
              <span className="avatar">{avatar}</span>

              <span className="sidebar-profile-copy">
              <strong>{user.name}</strong>
              <small>Private by design</small>
            </span>
            </button>
          </div>
        </aside>

        <main className="main-content">
          <header className="topbar">
            <button
                className="mobile-menu"
                aria-label="Open navigation"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
            >
              <Menu size={20} />
            </button>

            <div className="breadcrumb">
            <span className="breadcrumb-brand">
              Smart Finance Tracker
            </span>
              <span aria-hidden="true">/</span>
              <span>{t(section[1])}</span>
            </div>

            <div className="topbar-right">
            <span className="today-label">
              {new Date().toLocaleDateString(undefined, {
                weekday: "short",
                day: "numeric",
                month: "short"
              })}
            </span>

              <button
                  className="settings-open button button-secondary"
                  onClick={() => setSettings(true)}
              >
                <Settings size={17} />
                <span>Settings</span>
              </button>

              <button
                  className="profile-button"
                  aria-label="Your profile"
                  onClick={() => setProfileOpen(true)}
              >
                <span className="avatar">{avatar}</span>
                <span className="profile-name">{user.name}</span>
              </button>
            </div>
          </header>

          {notice && (
              <div
                  className={"notice" + (notice.error ? " is-error" : "")}
                  role="status"
              >
                {notice.message}
              </div>
          )}

          {ready && children}

          <footer className="page-footer">
            <span>Clear, text-first access. No sound is required.</span>
            <span>SmartFinanceTracker · Personal workspace</span>
          </footer>
        </main>

        {settings && (
            <SettingsDialog
                close={() => setSettings(false)}
                reading={reading}
                setReading={setReading}
            />
        )}

        {profileOpen && (
            <ProfileDialog
                user={user}
                close={() => setProfileOpen(false)}
                onLogout={onLogout}
            />
        )}
      </div>
  );
}
