import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import Container from "../../components/container/Container";
import LeaguesSidebar from "../../components/LeaguesSidebar/LeaguesSidebar";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";
import { useSiteSettings } from "../../hooks/useSiteSettings";
import { usePageMeta } from "../../hooks/usePageMeta";
import {
  formatLocalGroupHeader,
  isMatchFinished,
  isMatchLive,
  parseMatchTimestamp,
} from "../../utils/matchTime";

const SPORT_BANNERS = {
  soccer: "https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=960&q=70",
  basketball: "https://images.unsplash.com/photo-1504450758481-7338eba7524a?auto=format&fit=crop&w=960&q=70",
  fighting: "https://images.unsplash.com/photo-1549719386-74dfcbf7dbed?auto=format&fit=crop&w=960&q=70",
  "american-football": "https://images.unsplash.com/photo-1566577739112-5180d4bf9390?auto=format&fit=crop&w=960&q=70",
  rugby: "https://images.unsplash.com/photo-1517466787929-bc90951d0974?auto=format&fit=crop&w=960&q=70",
  hockey: "https://images.unsplash.com/photo-1580748141549-71748dbe0bdc?auto=format&fit=crop&w=960&q=70",
  motorsport: "https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=960&q=70",
  golf: "https://images.unsplash.com/photo-1535131749006-b7f58c99034b?auto=format&fit=crop&w=960&q=70",
  tennis: "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=960&q=70",
  darts: "https://images.unsplash.com/photo-1628891890467-b79f2c8ba9dc?auto=format&fit=crop&w=960&q=70",
  cycling: "https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=960&q=70",
  baseball: "https://images.unsplash.com/photo-1508344928928-7165b67de128?auto=format&fit=crop&w=960&q=70",
};

function buildDateTabs() {
  const tabs = [{ key: "all", label: "All" }];
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    let label = "";
    if (i === 0) label = "Today";
    else if (i === 1) label = "Tomorrow";
    else {
      const dayNum = d.getDate();
      const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
      label = `${dayNum} ${weekday}`;
    }
    tabs.push({ key: iso, label });
  }
  return tabs;
}

function TeamBadge({ src, name }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className="h-6 w-6 object-contain shrink-0"
        loading="lazy"
      />
    );
  }
  const initials = String(name || "?")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-white/10 text-[10px] font-bold text-slate-600 dark:text-slate-300">
      {initials}
    </span>
  );
}

const CategoryPage = () => {
  const { sport: rawSport = "all", leagueSlug: rawLeagueSlug = null } = useParams();
  const [searchParams] = useSearchParams();
  const sport = String(rawSport || "all").split("&")[0] || "all";
  const leagueFromQuery = String(searchParams.get("league") || "").split("&")[0].trim();
  const leagueSlug = rawLeagueSlug
    ? String(rawLeagueSlug).split("&")[0] || null
    : leagueFromQuery || null;
  const axiosPublic = useAxiosPublic();
  const { brand, matchDurationHours, homeBannerUrl } = useSiteSettings();
  const [selectedDate, setSelectedDate] = useState("all");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const dateTabs = useMemo(() => buildDateTabs(), []);

  const { data: sports = [] } = useQuery({
    queryKey: ["sports"],
    queryFn: async () => {
      const res = await axiosPublic.get("/sports");
      return res.data?.sports || [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const { data: leagueData = { leagues: [], topLeagues: [] } } = useQuery({
    queryKey: ["leagues", sport],
    queryFn: async () => {
      const res = await axiosPublic.get(`/leagues?sport=${encodeURIComponent(sport)}`);
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
  });

  const activeSport = sport === "all" ? null : sports.find((s) => s.slug === sport);
  const activeLeague = leagueSlug
    ? (leagueData.leagues || []).find((l) => l.slug === leagueSlug)
    : null;
  const leagueSportObj = activeLeague?.sport
    ? sports.find((s) => s.slug === activeLeague.sport)
    : null;
  const heroTitle =
    activeLeague?.name ||
    activeSport?.name ||
    (sport === "all" ? "All Sports" : sport.replace(/-/g, " "));
  const heroBadge =
    activeLeague?.badge ||
    (sport !== "all" ? leagueData.topLeagues?.[0]?.badge || "" : "");
  const heroBanner =
    activeSport?.bannerUrl ||
    leagueSportObj?.bannerUrl ||
    (activeLeague?.sport ? SPORT_BANNERS[activeLeague.sport] : null) ||
    (sport === "all" && homeBannerUrl ? homeBannerUrl : null) ||
    SPORT_BANNERS[sport] ||
    SPORT_BANNERS.soccer;

  usePageMeta({
    title: `${heroTitle} Live Streams & Schedule — ${brand}`,
    description: `Watch ${heroTitle} live streams, upcoming fixtures, and multi-server feeds online on ${brand}.`,
  });

  const { data: events = [], isLoading: loading } = useQuery({
    queryKey: ["events", sport, leagueSlug, selectedDate],
    queryFn: async () => {
      const params = new URLSearchParams({ sport });
      if (leagueSlug) params.set("league", leagueSlug);
      if (selectedDate !== "all") params.set("date", selectedDate);
      const res = await axiosPublic.get(`/events?${params.toString()}`);
      return res.data?.events || [];
    },
    staleTime: 15 * 1000,
    refetchInterval: 20 * 1000,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });

  const grouped = useMemo(() => {
    const visible =
      selectedDate === "all"
        ? events.filter((ev) => !isMatchFinished(ev, now, matchDurationHours))
        : events;

    const sorted = [...visible].sort((a, b) => {
      const liveA = isMatchLive(a, now, matchDurationHours) ? 1 : 0;
      const liveB = isMatchLive(b, now, matchDurationHours) ? 1 : 0;
      if (liveA !== liveB) return liveB - liveA;
      const tsA = parseMatchTimestamp(a);
      const tsB = parseMatchTimestamp(b);
      if (Number.isFinite(tsA) && Number.isFinite(tsB)) return tsA - tsB;
      return String(a.strTimestamp || "").localeCompare(String(b.strTimestamp || ""));
    });

    const map = new Map();
    for (const ev of sorted) {
      const key = formatLocalGroupHeader(ev);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ev);
    }
    return Array.from(map.entries());
  }, [events, selectedDate, now, matchDurationHours]);

  return (
    <Container>
      <div className="py-2 sm:py-3">
        <div className="flex flex-col lg:flex-row gap-3 sm:gap-4">
          <LeaguesSidebar sport={sport} activeLeagueSlug={leagueSlug} />

          <div className="flex-1 min-w-0 space-y-3 sm:space-y-4">
            {/* Category Hero Banner */}
            <div className="relative h-20 sm:h-24 overflow-hidden rounded-lg sm:rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-[#11151e]">
              <img
                key={heroBanner}
                src={heroBanner}
                alt={heroTitle}
                fetchPriority="high"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                className="absolute inset-0 h-full w-full object-cover opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0b0e14]/95 via-[#0b0e14]/70 to-transparent" />
              <div className="relative z-10 flex h-full items-center gap-2.5 sm:gap-3 px-4 sm:px-5">
                {heroBadge ? (
                  <img
                    key={heroBadge}
                    src={heroBadge}
                    alt=""
                    width="32"
                    height="32"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="h-7 w-7 sm:h-8 sm:w-8 object-contain drop-shadow shrink-0"
                  />
                ) : activeSport?.imageUrl ? (
                  <img
                    key={activeSport.imageUrl}
                    src={activeSport.imageUrl}
                    alt={activeSport.name}
                    width="32"
                    height="32"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="h-7 w-7 sm:h-8 sm:w-8 object-contain drop-shadow shrink-0"
                  />
                ) : (
                  <span className="text-xl sm:text-2xl leading-none shrink-0">
                    {activeSport?.icon || "🏆"}
                  </span>
                )}
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  {heroTitle}
                </h1>
              </div>
            </div>

            {/* Date Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              {dateTabs.map((tab) => {
                const active = selectedDate === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSelectedDate(tab.key)}
                    className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent)] text-slate-950"
                        : "border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161b26] text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]/50"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Upcoming Matches Card */}
            <section className="rounded-lg sm:rounded-2xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[var(--bg-surface)] overflow-hidden">
              <div className="border-b border-slate-200 dark:border-white/[0.06] px-5 py-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Upcoming Matches
                </h2>
              </div>

              {loading ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-14 rounded-xl bg-slate-100 dark:bg-white/5 animate-pulse"
                    />
                  ))}
                </div>
              ) : grouped.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No upcoming matches scheduled yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedDate("all")}
                    className="mt-3 rounded-full bg-[var(--accent)]/15 px-4 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/25 cursor-pointer"
                  >
                    Show all dates
                  </button>
                </div>
              ) : (
                <div className="py-2">
                  {grouped.map(([groupLabel, items]) => (
                    <div key={groupLabel} className="pt-2">
                      <div className="flex items-center gap-2.5 px-5 py-2">
                        <span className="h-4 w-[3px] rounded-full bg-[var(--accent)]" />
                        <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          {groupLabel}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {items.map((ev) => {
                          const live = isMatchLive(ev, now, matchDurationHours);
                          return (
                            <Link
                              key={ev.idEvent}
                              to={`/match/${ev.slug}`}
                              className={`flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3 px-3 sm:px-4 py-2.5 transition-colors ${
                                live
                                  ? "mx-2 sm:mx-3 my-1 rounded-lg sm:rounded-xl bg-[var(--accent)]/15 dark:bg-[#10331e] hover:bg-[var(--accent)]/20 dark:hover:bg-[#144026]"
                                  : "border-t border-slate-200 dark:border-white/[0.06] first:border-t-0 hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                              }`}
                            >
                              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 md:w-60 shrink-0 min-w-0">
                                {live && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm shrink-0">
                                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                    LIVE NOW
                                  </span>
                                )}
                                {ev.strLeagueBadge && (
                                  <img
                                    src={ev.strLeagueBadge}
                                    alt={ev.strLeague}
                                    className="h-4 w-4 object-contain shrink-0"
                                    loading="lazy"
                                  />
                                )}
                                <span className="truncate">{ev.strLeague}</span>
                              </div>

                              <div className="flex flex-1 items-center justify-between md:justify-center gap-2 sm:gap-3 min-w-0">
                                {ev.strAwayTeam && ev.strAwayTeam.trim() ? (
                                  <>
                                    <div className="flex flex-row-reverse md:flex-row items-center justify-end gap-2 min-w-0 flex-1">
                                      <span className="truncate text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-white md:text-right">
                                        {ev.strHomeTeam}
                                      </span>
                                      <TeamBadge src={ev.strHomeTeamBadge} name={ev.strHomeTeam} />
                                    </div>

                                    <span
                                      className={`px-1.5 sm:px-2 text-[11px] font-semibold shrink-0 ${
                                        live ? "text-[var(--accent)]" : "text-slate-400"
                                      }`}
                                    >
                                      vs
                                    </span>

                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <TeamBadge src={ev.strAwayTeamBadge} name={ev.strAwayTeam} />
                                      <span className="truncate text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-white">
                                        {ev.strAwayTeam}
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <TeamBadge
                                      src={ev.strHomeTeamBadge || ev.strLeagueBadge}
                                      name={ev.strEvent}
                                    />
                                    <span className="truncate text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-white">
                                      {ev.strEvent}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-end md:w-28 shrink-0">
                                {live && (
                                  <span className="inline-flex items-center justify-center rounded-full bg-[var(--accent)] px-3.5 py-1 text-[11px] font-bold text-slate-950 shadow-sm whitespace-nowrap">
                                    Watch live
                                  </span>
                                )}
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </Container>
  );
};

export default CategoryPage;
