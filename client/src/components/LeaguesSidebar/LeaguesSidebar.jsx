import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";

function LeagueBadgeImg({ src, name }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className="h-5 w-5 object-contain shrink-0"
        loading="lazy"
      />
    );
  }
  return <BadgeFallback name={name} />;
}

function BadgeFallback({ name }) {
  const initials = String(name || "?")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-white/10 text-[9px] font-bold text-slate-600 dark:text-slate-300">
      {initials}
    </span>
  );
}

const LeaguesSidebar = ({ sport = "soccer", activeLeagueSlug = null }) => {
  const axiosPublic = useAxiosPublic();
  const [filter, setFilter] = useState("");
  const [openCountries, setOpenCountries] = useState({});
  const [mobileModalOpen, setMobileModalOpen] = useState(false);

  const {
    data = { total: 0, topLeagues: [], countries: [], leagues: [] },
    isLoading,
  } = useQuery({
    queryKey: ["leagues", sport],
    queryFn: async () => {
      const res = await axiosPublic.get(`/leagues?sport=${encodeURIComponent(sport)}`);
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
  });

  const q = filter.trim().toLowerCase();

  const filteredTopAll = (data.topLeagues || []).filter(
    (l) =>
      !q ||
      String(l?.name || "").toLowerCase().includes(q) ||
      String(l?.country || "").toLowerCase().includes(q)
  );
  const filteredTop =
    sport === "all" && !q ? filteredTopAll.slice(0, 6) : filteredTopAll;

  const filteredCountries = (data.countries || [])
    .map((c) => ({
      ...c,
      leagues: (c.leagues || []).filter(
        (l) =>
          !q ||
          String(l?.name || "").toLowerCase().includes(q) ||
          String(c?.country || "").toLowerCase().includes(q)
      ),
    }))
    .filter((c) => c.leagues.length > 0);

  const toggleCountry = (country) => {
    setOpenCountries((prev) => ({ ...prev, [country]: !prev[country] }));
  };

  const quickLeagues =
    (data.topLeagues || []).length > 0 ? data.topLeagues : data.leagues || [];

  const getLeagueHref = (league) => {
    if (sport === "all") {
      return `/?league=${encodeURIComponent(league.slug)}`;
    }
    return `/cate/${league.sport || sport}/${league.slug}`;
  };

  const resetLeagueHref = sport === "all" ? "/" : `/cate/${sport}`;

  const renderSidebarSkeleton = () => (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-full rounded-xl bg-slate-200 dark:bg-white/10" />
      <div className="space-y-2.5">
        <div className="h-3 w-24 rounded bg-slate-200 dark:bg-white/10" />
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="flex items-center gap-2 px-1.5 py-1">
            <div className="h-3 w-3 rounded bg-slate-200 dark:bg-white/10 shrink-0" />
            <div className="h-5 w-5 rounded-full bg-slate-200 dark:bg-white/10 shrink-0" />
            <div className="h-3.5 flex-1 rounded bg-slate-200 dark:bg-white/10" />
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 dark:border-white/6 pt-3 space-y-2.5">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="flex items-center justify-between px-1.5 py-1.5">
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-3 w-5 rounded bg-slate-200 dark:bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );

  const renderSidebarBody = (onSelect) => {
    if (isLoading) return renderSidebarSkeleton();
    return (
      <div className="space-y-4">
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z" />
        </svg>
        <input
          type="text"
          aria-label="Search league or country"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search league or country"
          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161b26] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      {/* Top Leagues */}
      {filteredTop.length > 0 && (
        <div>
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
            TOP LEAGUES
          </div>
          <ul className="space-y-1.5">
            {filteredTop.map((league, idx) => {
              const isActive = activeLeagueSlug === league.slug;
              return (
                <li key={league.id}>
                  <Link
                    to={getLeagueHref(league)}
                    onClick={onSelect}
                    className={`flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-xs transition-colors ${
                      isActive
                        ? "bg-[var(--accent)]/15 text-[var(--accent)] font-semibold"
                        : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                    }`}
                  >
                    <span className="w-3.5 text-[11px] text-slate-500 font-medium tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <LeagueBadgeImg src={league.badge} name={league.name} />
                    <span className="truncate">{league.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Countries Accordion */}
      {filteredCountries.length > 0 && (
        <div className="border-t border-slate-200 dark:border-white/6 pt-3 space-y-1">
          {filteredCountries.map((group) => {
            const isOpen = Boolean(openCountries[group.country] || q);
            return (
              <div key={group.country}>
                <button
                  type="button"
                  onClick={() => toggleCountry(group.country)}
                  className="flex w-full items-center justify-between rounded-lg px-1.5 py-2 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span>{group.country}</span>
                  <span className="text-[11px] text-slate-400">{group.count}</span>
                </button>
                {isOpen && (
                  <ul className="mt-1 space-y-1">
                    {group.leagues.map((l) => (
                      <li key={l.id || l._id}>
                        <Link
                          to={getLeagueHref(l)}
                          onClick={onSelect}
                          className={`flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-xs transition-colors ${
                            activeLeagueSlug === l.slug
                              ? "bg-[var(--accent)]/15 text-[var(--accent)] font-semibold"
                              : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                          }`}
                        >
                          <LeagueBadgeImg src={l.badge} name={l.name} />
                          <span className="truncate">{l.name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      </div>
    );
  };

  return (
    <>
      {/* Mobile Quick League Pills + "All >" Button */}
      <div className="flex lg:hidden items-center gap-2">
        <div className="flex flex-1 items-center gap-2 overflow-x-auto no-scrollbar">
          {isLoading
            ? [1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-7 w-24 shrink-0 rounded-full bg-slate-200 dark:bg-white/10 animate-pulse"
                />
              ))
            : quickLeagues.map((league) => {
                const isActive = activeLeagueSlug === league.slug;
                return (
                  <Link
                    key={league.id}
                    to={getLeagueHref(league)}
                    className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--accent)] text-slate-950 font-semibold"
                        : "border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26] text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {league.name}
                  </Link>
                );
              })}
        </div>
        <button
          type="button"
          onClick={() => setMobileModalOpen(true)}
          className="shrink-0 rounded-full bg-slate-900 dark:bg-white px-3.5 py-1.5 text-xs font-bold text-white dark:text-slate-950 cursor-pointer"
        >
          All ›
        </button>
      </div>

      {/* Mobile All Leagues Modal */}
      {mobileModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[82vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                <span>Leagues</span>
                {isLoading ? (
                  <span className="inline-block h-4 w-7 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
                ) : (
                  <span className="text-slate-400 font-medium">· {data.total || 0}</span>
                )}
              </h2>
              <button
                type="button"
                onClick={() => setMobileModalOpen(false)}
                className="rounded-full px-2.5 py-1 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            {renderSidebarBody(() => setMobileModalOpen(false))}
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[270px] xl:w-[280px] shrink-0">
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[var(--bg-surface)] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
              <span>Leagues</span>
              {isLoading ? (
                <span className="inline-block h-4 w-7 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
              ) : (
                <span className="text-slate-400 font-medium">· {data.total || 0}</span>
              )}
            </h2>
            {activeLeagueSlug && (
              <Link
                to={resetLeagueHref}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                All
              </Link>
            )}
          </div>
          {renderSidebarBody(undefined)}
        </div>
      </aside>
    </>
  );
};

export default LeaguesSidebar;
