import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet } from "react-router";
import { useApp } from "../context/AppContext";
import { useAxiosSecure } from "../hooks/useAxiosSecure";
import { useSiteSettings } from "../hooks/useSiteSettings";
import { usePageMeta } from "../hooks/usePageMeta";
import NotFoundPage from "../pages/NotFound/NotFoundPage";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: "📊", end: true },
  { to: "/dashboard/matches", label: "Matches & Import", icon: "📅" },
  { to: "/dashboard/categories", label: "Categories", icon: "⚽" },
  { to: "/dashboard/leagues", label: "Leagues", icon: "🏆" },
  { to: "/dashboard/streams", label: "Stream Embeds", icon: "📺" },
  { to: "/dashboard/pricing", label: "Pricing Plans", icon: "💳" },
  { to: "/dashboard/users", label: "Manage Users", icon: "👥" },
  { to: "/dashboard/contacts", label: "Contact Messages", icon: "✉️" },
  { to: "/dashboard/settings", label: "Site Settings", icon: "⚙️" },
];

const TYPE_META = {
  visit: { label: "Visit", cls: "bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300" },
  watching: { label: "Watching", cls: "bg-[var(--accent)]/15 text-[var(--accent)]" },
  register: { label: "Signup", cls: "bg-blue-500/15 text-blue-400" },
  plan_click: { label: "Plan Click", cls: "bg-amber-500/15 text-amber-400" },
  subscribed: { label: "Subscribed", cls: "bg-[var(--accent)]/20 text-[var(--accent)]" },
  contact: { label: "Contact", cls: "bg-emerald-500/15 text-emerald-400" },
  missing_server: {
    label: "Warning",
    cls: "bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/40",
  },
};

function formatTimeAgo(dateStr) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 15) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function DashboardBrandLogo({ logoUrl, brand, showBrandText, brandInitial }) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    return (
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src={logoUrl}
          alt={brand}
          onError={() => setFailed(true)}
          className="h-8 w-auto max-w-[130px] object-contain shrink-0"
        />
        {showBrandText ? (
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
              {brand} <span className="text-[var(--accent)]">Admin</span>
            </div>
            <div className="text-[11px] text-slate-400">Control Panel</div>
          </div>
        ) : (
          <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent)] shrink-0">
            Admin
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-slate-950 font-black text-base">
        {brandInitial}
      </span>
      <div className="min-w-0">
        <div className="text-base font-bold text-slate-900 dark:text-white leading-tight truncate">
          {brand} <span className="text-[var(--accent)]">Admin</span>
        </div>
        <div className="text-[11px] text-slate-400">Control Panel</div>
      </div>
    </div>
  );
}

const DashboardLayout = () => {
  const { user, authLoading, theme, toggleTheme, logout } = useApp();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { brand, logoUrl, lightLogoUrl, showBrandText, brandInitial } = useSiteSettings();
  const activeLogoUrl =
    theme === "light" ? lightLogoUrl || logoUrl : logoUrl || lightLogoUrl;
  usePageMeta({ title: `${brand} Admin Dashboard`, noIndex: true });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const desktopNotifRef = useRef(null);
  const mobileNotifRef = useRef(null);

  const isAdmin = user?.role === "admin";

  const { data: notifData = { unreadCount: 0, notifications: [] } } = useQuery({
    queryKey: ["admin-notifications"],
    queryFn: async () => (await axiosSecure.get("/admin/notifications")).data,
    enabled: Boolean(isAdmin),
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });

  const { data: liveData } = useQuery({
    queryKey: ["admin-live-overview"],
    queryFn: async () => (await axiosSecure.get("/admin/live-overview")).data,
    enabled: Boolean(isAdmin),
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });

  const markReadMutation = useMutation({
    mutationFn: () => axiosSecure.patch("/admin/notifications/read-all"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  const clearNotifMutation = useMutation({
    mutationFn: () => axiosSecure.delete("/admin/notifications"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  useEffect(() => {
    const onDocClick = (e) => {
      const inDesktop = desktopNotifRef.current && desktopNotifRef.current.contains(e.target);
      const inMobile = mobileNotifRef.current && mobileNotifRef.current.contains(e.target);
      if (!inDesktop && !inMobile) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const onlineCount = liveData?.presence?.onlineCount || 0;
  const watchingCount = liveData?.presence?.watchingCount || 0;
  const liveMissingServers = liveData?.analytics?.liveMissingServers || [];
  const unreadCount = notifData.unreadCount || 0;
  const notifications = notifData.notifications || [];

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="h-10 w-10 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return <NotFoundPage />;
  }

  const renderNavLinks = (onNavigate) => (
    <nav className="space-y-1">
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? "bg-[var(--accent)] text-slate-950 font-bold"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
            }`
          }
        >
          <span className="text-base leading-none">{item.icon}</span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );

  const renderNotificationBell = (ref) => (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setNotifOpen((v) => !v)}
        aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#161b26] text-slate-700 dark:text-slate-200 hover:border-[var(--accent)] cursor-pointer"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-extrabold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-4 py-3 text-xs">
            <span className="font-bold text-slate-900 dark:text-white">
              Notifications ({unreadCount} unread)
            </span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markReadMutation.mutate()}
                  className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Mark read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearNotifMutation.mutate()}
                  className="font-semibold text-red-400 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.06]">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => {
                const meta = TYPE_META[n.type] || TYPE_META.visit;
                const isWarn = n.type === "missing_server";
                const rowClass = `px-4 py-3 text-xs space-y-1 block ${
                  isWarn
                    ? "bg-amber-500/10 hover:bg-amber-500/15"
                    : !n.read
                    ? "bg-[var(--accent)]/[0.06]"
                    : ""
                }`;
                const content = (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase shrink-0 ${meta.cls}`}>
                          {meta.label}
                        </span>
                        <span
                          className={`font-semibold truncate ${
                            isWarn
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {n.title}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {formatTimeAgo(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      {n.message}
                    </p>
                  </>
                );
                return isWarn ? (
                  <Link
                    key={n._id}
                    to="/dashboard/streams"
                    onClick={() => setNotifOpen(false)}
                    className={rowClass}
                  >
                    {content}
                  </Link>
                ) : (
                  <div key={n._id} className={rowClass}>
                    {content}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#0e121a] p-4 justify-between">
        <div className="space-y-6">
          <Link to="/dashboard" className="block px-2 pt-1">
            <DashboardBrandLogo
              key={activeLogoUrl}
              logoUrl={activeLogoUrl}
              brand={brand}
              showBrandText={showBrandText}
              brandInitial={brandInitial}
            />
          </Link>

          {renderNavLinks(undefined)}
        </div>

        <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.07] pt-4">
          <Link
            to="/cate/soccer"
            className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]"
          >
            <span>← Back to Live Site</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex-1 rounded-xl border border-red-500/30 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-black/70 backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        >
          <div
            className="w-64 bg-white dark:bg-[#0e121a] h-full p-4 flex flex-col justify-between border-r border-slate-200 dark:border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between px-2 gap-2">
                <DashboardBrandLogo
                  key={activeLogoUrl}
                  logoUrl={activeLogoUrl}
                  brand={brand}
                  showBrandText={showBrandText}
                  brandInitial={brandInitial}
                />
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {renderNavLinks(() => setSidebarOpen(false))}
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.07] pt-4">
              <Link
                to="/cate/soccer"
                className="block rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2 text-center text-xs font-semibold"
              >
                ← Back to Live Site
              </Link>
              <button
                type="button"
                onClick={logout}
                className="w-full rounded-xl border border-red-500/30 py-2 text-xs font-semibold text-red-400 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Desktop Top Bar */}
        <header className="hidden lg:flex sticky top-0 z-30 h-14 items-center justify-between border-b border-slate-200 dark:border-white/[0.07] bg-white/95 dark:bg-[#0e121a]/95 px-8 backdrop-blur-md">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-3.5 py-1 text-xs font-semibold text-[var(--accent)]"
          >
            <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
            <span>
              {onlineCount} Online · {watchingCount} Watching Live
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {renderNotificationBell(desktopNotifRef)}
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {user?.name}
            </div>
          </div>
        </header>

        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 dark:border-white/[0.07] bg-white/95 dark:bg-[#0e121a]/95 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            ☰ Menu
          </button>
          <span className="text-sm font-bold">
            {brand} <span className="text-[var(--accent)]">Admin</span>
          </span>
          <div className="flex items-center gap-2">
            {renderNotificationBell(mobileNotifRef)}
            <button
              type="button"
              onClick={toggleTheme}
              className="h-8 w-8 rounded-full border border-slate-200 dark:border-white/10 text-xs cursor-pointer"
            >
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-5">
          {liveMissingServers.length > 0 && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="font-bold text-amber-700 dark:text-amber-300">
                  ⚠ {liveMissingServers.length} Live Match
                  {liveMissingServers.length === 1 ? "" : "es"} Missing Stream Server
                </div>
                <div className="text-[11px] text-amber-700/90 dark:text-amber-200/90 truncate">
                  {liveMissingServers.map((m) => m.strEvent).join(" · ")}
                </div>
              </div>
              <Link
                to="/dashboard/streams"
                className="rounded-full bg-amber-500 hover:bg-amber-400 px-4 py-1.5 text-[11px] font-bold text-slate-950 shrink-0 text-center"
              >
                Add Server →
              </Link>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
