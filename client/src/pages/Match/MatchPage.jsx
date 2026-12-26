import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import Container from "../../components/container/Container";
import LeaguesSidebar from "../../components/LeaguesSidebar/LeaguesSidebar";
import { useApp } from "../../context/AppContext";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";
import { useSiteSettings } from "../../hooks/useSiteSettings";
import { usePageMeta } from "../../hooks/usePageMeta";
import { usePresenceHeartbeat } from "../../hooks/usePresenceHeartbeat";
import { getDeviceId } from "../../utils/deviceId";
import {
  formatCountdown,
  formatLocalMatchDate,
  isMatchFinished,
  isMatchLive,
} from "../../utils/matchTime";

function TeamLogo({ src, name, size = "lg" }) {
  const [failed, setFailed] = useState(false);
  const sizeCls = size === "sm" ? "h-8 w-8 sm:h-9 sm:w-9" : "h-16 w-16 sm:h-20 sm:w-20";
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeCls} object-contain shrink-0`}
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
    <span
      className={`flex ${sizeCls} shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-extrabold text-white border border-white/15`}
    >
      {initials}
    </span>
  );
}

function buildAutoplayUrl(rawUrl) {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has("autoplay")) {
      u.searchParams.set("autoplay", "1");
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function PlanPerks() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-200">
      <span className="inline-flex items-center gap-1.5">
        <span className="text-[var(--accent)] font-bold">✓</span>
        One-time payment
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="text-[var(--accent)] font-bold">✓</span>
        Instant access
      </span>
    </div>
  );
}

function MatchBackdrop({ event }) {
  const [bgFailed, setBgFailed] = useState(false);

  if (event?.backgroundUrl && !bgFailed) {
    return (
      <img
        src={event.backgroundUrl}
        alt=""
        onError={() => setBgFailed(true)}
        className="absolute inset-0 h-full w-full object-cover pointer-events-none"
      />
    );
  }

  return null;
}

const MatchPage = () => {
  const { slug: rawSlug } = useParams();
  const slug = rawSlug ? String(rawSlug).split("&")[0] : "";
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useApp();
  const axiosPublic = useAxiosPublic();
  const { brand, matchDurationHours } = useSiteSettings();

  const [now, setNow] = useState(() => Date.now());

  const isUserLoggedIn = Boolean(user);
  const isUserExpired = Boolean(
    user &&
      user.role !== "admin" &&
      ((user.planExpiresAt && new Date(user.planExpiresAt).getTime() <= now) || user.isExpired)
  );
  const hasActivePass = Boolean(
    user?.role === "admin" || (user?.hasPass && !isUserExpired)
  );

  const { data: event = null, isLoading: loading } = useQuery({
    queryKey: ["event", slug, isUserLoggedIn, hasActivePass],
    queryFn: async () => {
      const token = localStorage.getItem("centgo_token");
      const headers = { "X-Device-Id": getDeviceId() };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await axiosPublic.get(`/events/${encodeURIComponent(slug)}`, {
        headers,
      });
      return res.data?.event || null;
    },
    staleTime: 5 * 1000,
    refetchInterval: 10 * 1000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const countdown = event ? formatCountdown(event, now) : null;
  const countdownEnded = Boolean(event) && countdown === null;
  const isGameOver = Boolean(
    event && (event.isFinished || isMatchFinished(event, now, matchDurationHours))
  );
  const liveNow = Boolean(
    event && !isGameOver && (isMatchLive(event, now, matchDurationHours) || countdownEnded)
  );
  const sources = Array.isArray(event?.sources) ? event.sources : [];

  const isExpiredSub = Boolean(
    user && user.role !== "admin" && (isUserExpired || event?.subscriptionExpired)
  );
  const trialEnabled = Boolean(event?.trial?.enabled);
  const trialExpiresMs = event?.trial?.expiresAt
    ? new Date(event.trial.expiresAt).getTime()
    : 0;
  const trialRemaining =
    trialExpiresMs > 0 ? Math.max(0, Math.ceil((trialExpiresMs - now) / 1000)) : 0;
  const guestTrialUsed = Boolean(
    !user &&
      !isGameOver &&
      countdownEnded &&
      trialEnabled &&
      (event?.trial?.used || (trialExpiresMs > 0 && trialRemaining === 0))
  );
  const guestTrialEnded = guestTrialUsed;
  const canPlayGuestTrial = Boolean(
    !user &&
      !isGameOver &&
      countdownEnded &&
      trialEnabled &&
      !event?.trial?.used &&
      sources.length > 0 &&
      trialRemaining > 0
  );
  const canPlayStream = Boolean(
    !isGameOver && countdownEnded && sources.length > 0 && (hasActivePass || canPlayGuestTrial)
  );
  const rawServerParam = Number(searchParams.get("server"));
  const safeServerIdx =
    sources.length > 0 && Number.isInteger(rawServerParam) && rawServerParam >= 1 && rawServerParam <= sources.length
      ? rawServerParam - 1
      : 0;
  const activeUrl = sources[safeServerIdx]?.url || "";
  const iframeSrc = buildAutoplayUrl(activeUrl);

  useEffect(() => {
    if (sources.length === 0) return;
    const expected = String(safeServerIdx + 1);
    if (searchParams.get("server") !== expected) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("server", expected);
          return next;
        },
        { replace: true }
      );
    }
  }, [sources.length, safeServerIdx, searchParams, setSearchParams]);

  const handleSelectServer = (idx) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("server", String(idx + 1));
        return next;
      },
      { replace: true }
    );
  };
  const hasAwayTeam = Boolean(event?.strAwayTeam && event.strAwayTeam.trim());
  const displayTitle = hasAwayTeam
    ? `${event.strHomeTeam} vs ${event.strAwayTeam}`
    : event?.strEvent || event?.strHomeTeam || "";

  usePageMeta({
    title: displayTitle ? `${displayTitle} Live Stream — ${brand}` : `Live Match — ${brand}`,
    description: displayTitle
      ? `Watch ${displayTitle} (${event?.strLeague || "Live Sports"}) live stream online on ${brand}.`
      : `Watch live sports streams on ${brand}.`,
  });

  usePresenceHeartbeat({
    matchSlug: event?.slug || "",
    matchTitle: displayTitle,
    isWatching: Boolean(canPlayStream),
  });

  return (
    <Container>
      <div className="py-5 sm:py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          <LeaguesSidebar sport={event?.sport || "soccer"} activeLeagueSlug={event?.leagueSlug} />

          <div className="flex-1 min-w-0 space-y-5">
            {loading ? (
              <div className="h-96 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] animate-pulse" />
            ) : !event ? (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-10 text-center space-y-3">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Match not found</h1>
                <Link
                  to="/cate/soccer"
                  className="inline-block rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-bold text-slate-950"
                >
                  Back to Football Schedule
                </Link>
              </div>
            ) : (
              <>
                {/* Clean Match Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <TeamLogo
                        key={event.strHomeTeamBadge || "home"}
                        src={event.strHomeTeamBadge}
                        name={hasAwayTeam ? event.strHomeTeam : displayTitle}
                        size="sm"
                      />
                      {hasAwayTeam && (
                        <TeamLogo
                          key={event.strAwayTeamBadge || "away"}
                          src={event.strAwayTeamBadge}
                          name={event.strAwayTeam}
                          size="sm"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h1 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                        {displayTitle}
                      </h1>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatLocalMatchDate(event)}</span>
                        {isGameOver ? (
                          <span className="inline-flex items-center rounded-full bg-slate-200 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                            Ended
                          </span>
                        ) : liveNow ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-extrabold uppercase text-slate-950">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-950" />
                            LIVE
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:border-l sm:border-slate-200 sm:dark:border-white/10 sm:pl-4 shrink-0">
                    {event.strLeagueBadge && (
                      <img
                        src={event.strLeagueBadge}
                        alt={event.strLeague}
                        className="h-5 w-5 object-contain"
                      />
                    )}
                    <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                      {event.strLeague}
                    </span>
                  </div>
                </div>

                {/* 16:9 Stage */}
                <div className="relative aspect-video w-full overflow-hidden rounded-lg sm:rounded-2xl bg-[#070b12] shadow-2xl">
                  {canPlayStream ? (
                    <>
                      <iframe
                        key={iframeSrc}
                        src={iframeSrc}
                        title={event.strEvent}
                        className="h-full w-full border-0"
                        allow="autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; clipboard-write; gyroscope"
                        allowFullScreen
                      />
                      {canPlayGuestTrial && (
                        <div className="absolute right-3 top-3 z-20 flex items-center gap-2 rounded-full bg-black/80 backdrop-blur-md border border-white/15 pl-3.5 pr-1.5 py-1 text-xs text-white shadow-lg">
                          <span className="font-semibold">
                            Free preview:{" "}
                            <span className="text-[var(--accent)] tabular-nums">{trialRemaining}s</span>{" "}
                            left
                          </span>
                          <Link
                            to="/price"
                            className="rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1 text-[11px] font-bold text-slate-950"
                          >
                            Subscribe Now
                          </Link>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="relative flex h-full w-full flex-col items-center justify-center p-6 text-center text-white select-none">
                      {/* Custom Background Image */}
                      <MatchBackdrop
                        key={event.backgroundUrl || event.slug || "backdrop"}
                        event={event}
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/75 to-black/85 pointer-events-none" />

                      {/* State 0: Game Over */}
                      {isGameOver ? (
                        <div className="relative z-10 flex flex-col items-center gap-4 max-w-md">
                          {hasAwayTeam ? (
                            <div className="flex items-center gap-6 sm:gap-10 opacity-85">
                              <TeamLogo
                                key={event.strHomeTeamBadge || "over-home"}
                                src={event.strHomeTeamBadge}
                                name={event.strHomeTeam}
                              />
                              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                                Final
                              </span>
                              <TeamLogo
                                key={event.strAwayTeamBadge || "over-away"}
                                src={event.strAwayTeamBadge}
                                name={event.strAwayTeam}
                              />
                            </div>
                          ) : (
                            <TeamLogo
                              key={event.strHomeTeamBadge || event.strLeagueBadge || "over-solo"}
                              src={event.strHomeTeamBadge || event.strLeagueBadge}
                              name={displayTitle}
                            />
                          )}
                          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                            The game is over
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            Thanks for watching with {brand}! Check out our schedule for more
                            upcoming live matches.
                          </p>
                          <Link
                            to={`/cate/${event.sport || "soccer"}`}
                            className="mt-1 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-6 py-2.5 text-xs sm:text-sm font-bold text-slate-950 shadow-lg shadow-[var(--accent)]/25 transition-colors"
                          >
                            Browse Upcoming Matches
                          </Link>
                        </div>
                      ) : countdown ? (
                        <>
                          {!hasActivePass && (
                            <Link
                              to="/price"
                              className="absolute right-4 top-4 z-20 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg shadow-[var(--accent)]/25 transition-colors"
                            >
                              Subscribe Now
                            </Link>
                          )}
                          <div className="relative z-10 flex flex-col items-center gap-6 max-w-lg">
                            {hasAwayTeam ? (
                              <div className="flex items-center gap-8 sm:gap-14">
                                <div className="flex flex-col items-center gap-2.5">
                                  <TeamLogo
                                    key={event.strHomeTeamBadge || "stage-home"}
                                    src={event.strHomeTeamBadge}
                                    name={event.strHomeTeam}
                                  />
                                  <span className="text-xs sm:text-sm font-semibold text-white/95">
                                    {event.strHomeTeam}
                                  </span>
                                </div>

                                <span className="text-sm sm:text-base font-bold text-slate-300 lowercase">
                                  vs
                                </span>

                                <div className="flex flex-col items-center gap-2.5">
                                  <TeamLogo
                                    key={event.strAwayTeamBadge || "stage-away"}
                                    src={event.strAwayTeamBadge}
                                    name={event.strAwayTeam}
                                  />
                                  <span className="text-xs sm:text-sm font-semibold text-white/95">
                                    {event.strAwayTeam}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center gap-3">
                                <TeamLogo
                                  key={event.strHomeTeamBadge || event.strLeagueBadge || "stage-solo"}
                                  src={event.strHomeTeamBadge || event.strLeagueBadge}
                                  name={displayTitle}
                                />
                                <span className="text-base sm:text-lg font-bold text-white/95">
                                  {displayTitle}
                                </span>
                              </div>
                            )}

                            <div className="text-lg sm:text-2xl font-bold tracking-tight text-white drop-shadow">
                              Streaming opens in {countdown}
                            </div>
                          </div>
                        </>
                      ) : isExpiredSub ? (
                        /* State 2a: Live Now, Logged-in Subscription Expired */
                        <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
                          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                            Your subscription has expired
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            Renew your plan to continue watching live streams.
                          </p>
                          <PlanPerks />
                          <Link
                            to="/price"
                            className="mt-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-6 py-2.5 text-xs sm:text-sm font-bold text-slate-950 shadow-lg shadow-[var(--accent)]/25 transition-colors"
                          >
                            Renew Plan
                          </Link>
                        </div>
                      ) : guestTrialEnded ? (
                        /* State 2b: Live Now, One-Time Device Free Trial Ended */
                        <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
                          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                            Your free trial has ended
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            Upgrade to a plan to keep watching live.
                          </p>
                          <PlanPerks />
                          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                            <Link
                              to="/price"
                              className="rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg shadow-[var(--accent)]/25 transition-colors"
                            >
                              Subscribe Now
                            </Link>
                            <Link
                              to={`/auth/login?next=${encodeURIComponent(`/match/${slug}`)}`}
                              className="rounded-full border border-white/25 bg-white/10 hover:bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors"
                            >
                              Sign in
                            </Link>
                          </div>
                        </div>
                      ) : !hasActivePass ? (
                        /* State 2c: Live Now, User has NO active subscription */
                        <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
                          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                            This stream needs a plan
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            Premium streams play for subscribers with an active plan.
                          </p>
                          <PlanPerks />
                          <Link
                            to="/price"
                            className="mt-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg shadow-[var(--accent)]/25 transition-colors"
                          >
                            Subscribe Now
                          </Link>
                          {!user && (
                            <Link
                              to={`/auth/login?next=${encodeURIComponent(`/match/${slug}`)}`}
                              className="text-xs text-slate-300 hover:text-[var(--accent)] underline-offset-2 hover:underline"
                            >
                              Already have a plan? Sign in
                            </Link>
                          )}
                        </div>
                      ) : (
                        /* State 3: Subscribed & Live, no stream server configured */
                        <div className="relative z-10 flex flex-col items-center gap-3 max-w-md">
                          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 text-xl font-bold">
                            !
                          </span>
                          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                            Stream server not found
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            No broadcast server is available for this match right now. Please check
                            back shortly or contact support.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Server Switcher (Shown when stream is active and sources exist) */}
                {canPlayStream && (
                  <div className="rounded-lg sm:rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[var(--bg-surface)] p-3 sm:p-4 flex flex-wrap items-center gap-2 sm:gap-2.5">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                      Stream Servers:
                    </span>
                    {sources.map((srv, idx) => (
                      <button
                        key={`${srv.label}-${idx}`}
                        type="button"
                        onClick={() => handleSelectServer(idx)}
                        className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          safeServerIdx === idx
                            ? "bg-[var(--accent)] text-slate-950"
                            : "border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)]/50"
                        }`}
                      >
                        {srv.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </Container>
  );
};

export default MatchPage;
