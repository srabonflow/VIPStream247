import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, useLocation } from "react-router";
import { useApp } from "../../context/AppContext";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";
import { useSiteSettings } from "../../hooks/useSiteSettings";
import Container from "../container/Container";

function NavbarBrandLogo({ logoUrl, brand, showBrandText }) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    return (
      <>
        <img
          src={logoUrl}
          alt={brand}
          width="160"
          height="32"
          onError={() => setFailed(true)}
          className="h-8 w-auto max-w-[160px] object-contain"
        />
        {showBrandText && (
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {brand}
          </span>
        )}
      </>
    );
  }

  return (
    <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
      {brand}
    </span>
  );
}

const Navbar = () => {
  const { theme, toggleTheme, user, authLoading, logout, setSearchOpen } = useApp();
  const axiosPublic = useAxiosPublic();
  const { brand, logoUrl, lightLogoUrl, homeIcon, homeImageUrl, showBrandText } =
    useSiteSettings();
  const activeLogoUrl =
    theme === "light" ? lightLogoUrl || logoUrl : logoUrl || lightLogoUrl;
  const queryClient = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const moreRef = useRef(null);
  const profileRef = useRef(null);
  const mobileMoreRef = useRef(null);
  const location = useLocation();
  const hideSubNav = location.pathname.startsWith("/auth");

  const { data: sports = [] } = useQuery({
    queryKey: ["sports"],
    queryFn: async () => {
      const res = await axiosPublic.get("/sports");
      return res.data?.sports || [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const prefetchSport = useCallback(
    (sportSlug) => {
      if (!sportSlug) return;
      queryClient.prefetchQuery({
        queryKey: ["leagues", sportSlug],
        queryFn: async () => {
          const res = await axiosPublic.get(`/leagues?sport=${encodeURIComponent(sportSlug)}`);
          return res.data;
        },
        staleTime: 10 * 60 * 1000,
      });
      queryClient.prefetchQuery({
        queryKey: ["events", sportSlug, null, "all"],
        queryFn: async () => {
          const res = await axiosPublic.get(`/events?sport=${encodeURIComponent(sportSlug)}`);
          return res.data?.events || [];
        },
        staleTime: 60 * 1000,
      });
    },
    [axiosPublic, queryClient]
  );

  const primarySports = sports.filter((s) => s.primary !== false);
  const moreSports = sports.filter((s) => s.primary === false);
  const mobileFeaturedSports = primarySports.slice(0, 4);
  const mobileOverflowSports = [...primarySports.slice(4), ...moreSports];

  useEffect(() => {
    setMoreOpen(false);
    setProfileOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (e) => {
      const inDesktopMore = moreRef.current && moreRef.current.contains(e.target);
      const inMobileMore = mobileMoreRef.current && mobileMoreRef.current.contains(e.target);
      const inProfile = profileRef.current && profileRef.current.contains(e.target);
      if (!inDesktopMore && !inMobileMore) {
        setMoreOpen(false);
      }
      if (!inProfile) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <>
      <header className="relative z-40 border-b border-slate-200 dark:border-white/6 bg-white/95 dark:bg-[#0b0e14]/95 backdrop-blur-md">
      {/* Top Bar */}
      <Container>
        <div className="flex h-14 items-center justify-between gap-2">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2 shrink-0">
              <NavbarBrandLogo
                key={activeLogoUrl}
                logoUrl={activeLogoUrl}
                brand={brand}
                showBrandText={showBrandText}
              />
            </Link>

            <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
              <NavLink
                to="/why-us"
                className={({ isActive }) =>
                  isActive
                    ? "text-[var(--accent)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                }
              >
                Why Us?
              </NavLink>
              <NavLink
                to="/channels"
                className={({ isActive }) =>
                  isActive
                    ? "text-[var(--accent)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                }
              >
                Live Channels
              </NavLink>
              <NavLink
                to="/price"
                className={({ isActive }) =>
                  isActive
                    ? "text-[var(--accent)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                }
              >
                Pricing
              </NavLink>
              {/* {user?.role === "admin" && (
                <NavLink
                  to="/dashboard"
                  className={({ isActive }) =>
                    isActive
                      ? "text-[var(--accent)] font-semibold"
                      : "text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
                  }
                >
                  Dashboard
                </NavLink>
              )} */}
            </nav>
          </div>

          {/* Mobile Right Controls (Search circle + Menu pill) */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#161b26] text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#161b26] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer"
            >
              {mobileMenuOpen ? (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
              <span>Menu</span>
            </button>
          </div>

          {/* Desktop Right Controls */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="flex items-center gap-2 rounded-full border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#161b26] px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]/50 transition-colors cursor-pointer"
            >
              <svg className="h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z" />
              </svg>
              <span>Search</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark theme"
              aria-pressed={theme === "dark"}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m8.66-10h-1M4.34 12h-1m15.02 6.36l-.7-.7M6.34 6.34l-.7-.7m12.72 0l-.7.7M6.34 17.66l-.7.7M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>

            {authLoading ? (
              <div className="h-8 w-28 rounded-full bg-slate-200 dark:bg-white/10 animate-pulse" />
            ) : user ? (
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <svg className="h-4 w-4 text-slate-500 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <span>{user.name}</span>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26] p-2 shadow-2xl z-50 space-y-0.5">
                    {user.role === "admin" && (
                      <Link
                        to="/dashboard"
                        className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-colors"
                      >
                        Dashboard
                      </Link>
                    )}
                    <Link
                      to="/account"
                      className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Account
                    </Link>
                    {/* <Link
                      to="/price"
                      className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Plans
                    </Link> */}

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                      }}
                      className="w-full text-left rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  to="/auth/login"
                  className="rounded-full border border-[var(--accent)]/60 px-4 py-1.5 text-xs font-semibold text-slate-800 dark:text-white hover:bg-[var(--accent)]/10 transition-colors whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link
                  to="/price"
                  className="rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap"
                >
                  Get Pass
                </Link>
              </>
            )}
          </div>
        </div>
      </Container>

      {/* Sports Sub-Nav */}
      {!hideSubNav && (
        <div className="border-t border-slate-200 dark:border-white/6 bg-slate-50/90 dark:bg-[#0e121a]">
          <Container>
            {/* Mobile Circular Icon Row */}
            <div className="relative md:hidden py-2.5" ref={mobileMoreRef}>
              <div className="grid grid-cols-6 gap-1.5 text-center">
                <NavLink to="/" end className="flex flex-col items-center gap-1">
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-full border text-lg transition-all ${
                          isActive
                            ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/60 bg-[var(--accent)]/10"
                            : "border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26]"
                        }`}
                      >
                        {homeImageUrl ? (
                          <img
                            src={homeImageUrl}
                            alt="Home"
                            className="h-6 w-6 object-contain"
                          />
                        ) : (
                          homeIcon || "🏠"
                        )}
                      </span>
                      <span
                        className={`text-[10px] leading-tight truncate w-full ${
                          isActive
                            ? "font-bold text-slate-900 dark:text-white"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        Home
                      </span>
                    </>
                  )}
                </NavLink>

                {mobileFeaturedSports.map((item) => (
                  <NavLink
                    key={item.slug}
                    to={`/cate/${item.slug}`}
                    className="flex flex-col items-center gap-1"
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`flex h-11 w-11 items-center justify-center rounded-full border text-lg transition-all ${
                            isActive
                              ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/60 bg-[var(--accent)]/10"
                              : "border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26]"
                          }`}
                        >
                          {item.imageUrl ? (
                            <img src={item.imageUrl} alt={item.name} className="h-6 w-6 object-contain" />
                          ) : (
                            item.icon || "🏆"
                          )}
                        </span>
                        <span
                          className={`text-[10px] leading-tight line-clamp-2 w-full ${
                            isActive
                              ? "font-bold text-slate-900 dark:text-white"
                              : "text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {item.name}
                        </span>
                      </>
                    )}
                  </NavLink>
                ))}

                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26] text-sm font-bold text-slate-600 dark:text-slate-300">
                    •••
                  </span>
                  <span className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                    More
                  </span>
                </button>
              </div>

              {moreOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26] p-3 shadow-2xl z-50">
                  <div className="grid grid-cols-2 gap-1.5">
                    {mobileOverflowSports.map((s) => (
                      <Link
                        key={s.slug}
                        to={`/cate/${s.slug}`}
                        onClick={() => setMoreOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                      >
                        {s.imageUrl ? (
                          <img src={s.imageUrl} alt={s.name} className="h-4 w-4 object-contain shrink-0" />
                        ) : (
                          <span className="text-base leading-none">{s.icon || "🏆"}</span>
                        )}
                        <span className="truncate">{s.name}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Horizontal Tabs */}
            <div className="hidden md:flex items-center min-w-0 w-full">
              <div
                onWheel={(e) => {
                  if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth && e.deltaY !== 0) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
                className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar touch-pan-x"
              >
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `shrink-0 flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm border-b-2 transition-colors ${
                      isActive
                        ? "border-[var(--accent)] text-slate-900 dark:text-white font-semibold"
                        : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`
                  }
                >
                  {homeImageUrl ? (
                    <img
                      src={homeImageUrl}
                      alt="Home"
                      className="h-4 w-4 object-contain shrink-0"
                    />
                  ) : (
                    <span className="text-sm leading-none">{homeIcon || "🏠"}</span>
                  )}
                  <span>Home</span>
                </NavLink>

                {primarySports.map((item) => (
                  <NavLink
                    key={item.slug}
                    to={`/cate/${item.slug}`}
                    onMouseEnter={() => prefetchSport(item.slug)}
                    onFocus={() => prefetchSport(item.slug)}
                    className={({ isActive }) =>
                      `shrink-0 flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm border-b-2 transition-colors ${
                        isActive
                          ? "border-[var(--accent)] text-slate-900 dark:text-white font-semibold"
                          : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      }`
                    }
                  >
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} className="h-4 w-4 object-contain shrink-0" />
                    ) : (
                      <span className="text-sm leading-none">{item.icon || "🏆"}</span>
                    )}
                    <span>{item.name}</span>
                  </NavLink>
                ))}
              </div>

              {moreSports.length > 0 && (
                <div className="relative shrink-0" ref={moreRef}>
                  <button
                    type="button"
                    onClick={() => setMoreOpen((v) => !v)}
                    className="flex items-center gap-1 whitespace-nowrap px-3 py-2.5 text-sm border-b-2 border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                    <span>More</span>
                  </button>

                  {moreOpen && (
                    <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161b26] p-3 shadow-2xl z-50">
                      <div className="grid grid-cols-2 gap-1.5">
                        {moreSports.map((s) => (
                          <Link
                            key={s.slug}
                            to={`/cate/${s.slug}`}
                            onClick={() => setMoreOpen(false)}
                            onMouseEnter={() => prefetchSport(s.slug)}
                            onFocus={() => prefetchSport(s.slug)}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                          >
                            {s.imageUrl ? (
                              <img src={s.imageUrl} alt={s.name} className="h-4 w-4 object-contain shrink-0" />
                            ) : (
                              <span className="text-base leading-none">{s.icon || "🏆"}</span>
                            )}
                            <span className="truncate">{s.name}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Container>
        </div>
      )}
      </header>

      {/* Mobile Side Slider */}
      <div
        className={`fixed inset-0 z-50 md:hidden transition-opacity duration-200 ${
          mobileMenuOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={`relative ml-auto flex h-full w-72 max-w-[82vw] flex-col justify-between border-l border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e121a] p-5 shadow-2xl transition-transform duration-200 ease-out ${
            mobileMenuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="space-y-5 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 min-w-0"
              >
                <NavbarBrandLogo
                  key={`drawer-${activeLogoUrl}`}
                  logoUrl={activeLogoUrl}
                  brand={brand}
                  showBrandText={showBrandText}
                />
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-300 hover:border-[var(--accent)] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <nav className="space-y-1">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Home
              </Link>
              {user && (
                <Link
                  to="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Account ({user.name})
                </Link>
              )}
              <Link
                to="/why-us"
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Why Us?
              </Link>
              <Link
                to="/channels"
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Live Channels
              </Link>
              <Link
                to="/price"
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Pricing
              </Link>
              {user?.role === "admin" && (
                <Link
                  to="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10"
                >
                  Admin Dashboard
                </Link>
              )}
            </nav>
          </div>

          <div className="space-y-2.5 border-t border-slate-200 dark:border-white/10 pt-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full rounded-full border border-slate-200 dark:border-white/10 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--accent)] cursor-pointer"
            >
              {theme === "dark" ? "☀️ Light Mode" : "🌙 Dark Mode"}
            </button>

            {authLoading ? (
              <div className="h-9 w-full rounded-full bg-slate-200 dark:bg-white/10 animate-pulse" />
            ) : user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="w-full rounded-full border border-red-500/30 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                Sign out ({user.name})
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/auth/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-full border border-[var(--accent)]/60 py-2 text-center text-xs font-semibold text-slate-800 dark:text-white"
                >
                  Sign in
                </Link>
                <Link
                  to="/price"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-full bg-[var(--accent)] py-2 text-center text-xs font-semibold text-slate-950"
                >
                  Get Pass
                </Link>
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
};

export default Navbar;
