import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import Footer from "../components/Footer/Footer";
import Navbar from "../components/Navbar/Navbar";
import SearchModal from "../components/SearchModal/SearchModal";
import { usePresenceHeartbeat } from "../hooks/usePresenceHeartbeat";
import { useSiteSettings } from "../hooks/useSiteSettings";
import {
  captureTrackingParams,
  mergePersistedTrackingParams,
} from "../utils/checkoutUrl";
import { registerWebMcpTools } from "../utils/webMcp";

function AppShellSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f17] text-slate-400 animate-pulse">
      <div className="border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0f17]">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-4">
          <div className="h-7 w-32 rounded-lg bg-slate-200 dark:bg-white/10" />
          <div className="hidden md:flex items-center gap-4">
            <div className="h-4 w-16 rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-20 rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-14 rounded bg-slate-200 dark:bg-white/10" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-24 rounded-full bg-slate-200 dark:bg-white/10" />
            <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-white/10" />
          </div>
        </div>
        <div className="border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-[#0e121a]">
          <div className="mx-auto flex h-11 max-w-[1280px] items-center gap-3 px-4 overflow-hidden">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-4 w-20 shrink-0 rounded bg-slate-200 dark:bg-white/10" />
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1280px] px-4 py-6 space-y-5">
        <div className="h-32 w-full rounded-2xl bg-slate-200/70 dark:bg-white/5" />
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div className="hidden lg:block h-80 rounded-2xl bg-slate-200/70 dark:bg-white/5" />
          <div className="lg:col-span-3 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 rounded-xl bg-slate-200/70 dark:bg-white/5" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const MainLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  usePresenceHeartbeat({ enabled: !location.pathname.startsWith("/match/") });

  const { settings: siteSettings, hasLoadedSettings, isLoading } = useSiteSettings();
  const affiliateConfig = siteSettings?.affiliateConfig;

  useEffect(() => {
    registerWebMcpTools(navigate);
  }, [navigate]);

  useEffect(() => {
    let decodedPath = location.pathname;
    try {
      decodedPath = decodeURIComponent(location.pathname);
    } catch {
      decodedPath = location.pathname;
    }

    if (decodedPath.includes("&")) {
      const ampIdx = decodedPath.indexOf("&");
      const cleanPath = decodedPath.slice(0, ampIdx) || "/";
      const embeddedRaw = decodedPath.slice(ampIdx + 1);
      const searchRaw = location.search.replace(/^\?/, "");
      const combined = new URLSearchParams(
        [embeddedRaw, searchRaw].filter(Boolean).join("&")
      );
      captureTrackingParams(combined, affiliateConfig);
      const { params: merged } = mergePersistedTrackingParams(combined);
      const qs = merged.toString();
      navigate(`${cleanPath}${qs ? `?${qs}` : ""}${location.hash || ""}`, {
        replace: true,
      });
      return;
    }

    const params = new URLSearchParams(location.search);
    captureTrackingParams(params, affiliateConfig);

    if (!location.pathname.startsWith("/auth/reset")) {
      const { params: merged, changed } = mergePersistedTrackingParams(params);
      if (changed) {
        const qs = merged.toString();
        navigate(`${location.pathname}${qs ? `?${qs}` : ""}${location.hash || ""}`, {
          replace: true,
        });
      }
    }
  }, [location.pathname, location.search, location.hash, affiliateConfig, navigate]);

  if (!hasLoadedSettings && isLoading) {
    return <AppShellSkeleton />;
  }

  return (
    <div className="bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Navbar />
      <SearchModal />
      <main className=" min-h-[calc(100vh-254px)] ">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default MainLayout;
