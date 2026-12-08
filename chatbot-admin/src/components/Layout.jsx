import {
  BarChart3,
  Bot,
  Book,
  Clock,
  LogOut,
  MessageCircle,
  MessageSquareText,
  UsersRound,
  Gauge,
  Shield,
  Menu,
  X,
  ShieldCheck,
  FileText,
} from "lucide-react";

import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useLanguage, t } from "../contexts/LanguageContext";
import { useState } from "react";
import LicenseExpiredModal from "./LicenseExpiredModal";

const NO_PADDING_ROUTES = ["/chat"];

export default function Layout() {
  const { user, logout } = useAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Page access is driven by the Role table (user.permissions comes from login)
  const perms = user?.permissions || {};
  const noPadding = NO_PADDING_ROUTES.includes(location.pathname);
  const userInitials = (user?.name || "User")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const roleLabel = (user?.role || "User").replace(/_/g, " ");

  return (
    <div className="app-layout-modern">
      {/* Top Navigation Bar */}
      <header className="top-nav">
        <div className="nav-left">
          <button
            className="menu-btn"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="brand-mark-horizontal">
            <span className="brand-icon"><ShieldCheck size={22} strokeWidth={2} /></span>
            <div>
              <h2>SAATHI</h2>
              <p>Gujarat Police · Admin Console</p>
            </div>
          </div>
        </div>
        <div className="nav-right">
          <div className="user-info">
            <Bot size={16} />
            <span>{user?.name}</span>
          </div>
        </div>
      </header>

      {/* Sidebar Navigation */}
      <aside className={`sidebar-modern ${sidebarOpen ? "open" : ""}`}>
        <nav>
          <div className="nav-section">
            <span className="nav-section-label">Workspace</span>
            <NavLink
              to="/chat"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <MessageCircle size={18} />
              <span>{t('chat', language)}</span>
            </NavLink>
            {perms.can_view_all_admin_chats && (
              <NavLink
                to="/chats"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <MessageSquareText size={18} />
                <span>{t('chatHistory', language)}</span>
              </NavLink>
            )}
            {perms.can_access_train_ai && (
              <NavLink
                to="/train-ai"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Book size={18} />
                <span>{t('knowledgeBase', language)}</span>
              </NavLink>
            )}
            {perms.can_access_train_ai && (
              <NavLink
                to="/fir-knowledge-base"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <FileText size={18} />
                <span>FIR Knowledge Base</span>
              </NavLink>
            )}
          </div>
          <div className="nav-section">
            <span className="nav-section-label">Analytics & Administration</span>
            {perms.can_access_dashboard && (
              <NavLink
                to="/dashboard"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <BarChart3 size={18} />
                <span>{t('dashboard', language)}</span>
              </NavLink>
            )}
          {perms.can_access_token_usage && (
            <NavLink
              to="/token-usage"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Gauge size={18} />
              <span>{t('tokenUsage', language)}</span>
            </NavLink>
          )}
          {/* {perms.can_access_scheduler && (
            <NavLink
              to="/scheduler"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Clock size={18} />
              <span>{t('scheduler', language)}</span>
            </NavLink>
          )} */}
          {perms.can_manage_users && (
            <NavLink
              to="/users"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <UsersRound size={18} />
              <span>{t('userManagement', language)}</span>
            </NavLink>
          )}
          {perms.can_access_license_management && (
            <NavLink
              to="/license-management"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Shield size={18} />
              <span>{t('licenseManagement', language)}</span>
            </NavLink>
          )}
          </div>
        </nav>
        <div className="sidebar-user-profile">
          <div className="user-avatar" aria-hidden="true">{userInitials}</div>
          <div className="user-details">
            <p className="user-name">{user?.name || "User"}</p>
            <p className="user-role">{roleLabel}</p>
          </div>
          <button
            type="button"
            className="btn-logout-sidebar"
            title={t("logout", language)}
            aria-label={t("logout", language)}
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className={`main-content-modern ${noPadding ? "no-padding" : ""}`}>
        <Outlet />
      </main>

      <LicenseExpiredModal />
    </div>
  );
}
