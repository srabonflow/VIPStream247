import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { useApp } from "../../context/AppContext";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";

const SearchModal = () => {
  const { searchOpen, setSearchOpen } = useApp();
  const axiosPublic = useAxiosPublic();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    if (!searchOpen) {
      setQuery("");
      setDebouncedQuery("");
      return;
    }
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, setSearchOpen]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);

  const { data: results = { leagues: [], events: [] }, isFetching } = useQuery({
    queryKey: ["search", debouncedQuery],
    queryFn: async () => {
      const res = await axiosPublic.get(`/search?q=${encodeURIComponent(debouncedQuery)}`);
      return res.data;
    },
    enabled: Boolean(searchOpen && debouncedQuery),
  });

  if (!searchOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search matches and leagues"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-sm pt-20 px-4"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111827] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 dark:border-white/10 px-4 py-3">
          <svg aria-hidden="true" className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z" />
          </svg>
          <input
            type="text"
            autoFocus
            aria-label="Search teams, leagues, or matches"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search teams, leagues, or matches..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close search"
            onClick={() => setSearchOpen(false)}
            className="rounded-md px-2 py-0.5 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {isFetching && <p className="px-2 py-4 text-center text-xs text-slate-400">Searching...</p>}

          {!isFetching && !debouncedQuery && (
            <div className="px-2 py-3 text-xs text-slate-400">
              Try searching for <span className="text-[var(--accent)] font-medium">Arsenal</span>,{" "}
              <span className="text-[var(--accent)] font-medium">Premier League</span>, or{" "}
              <span className="text-[var(--accent)] font-medium">Lazio</span>.
            </div>
          )}

          {!isFetching && debouncedQuery && results.leagues?.length === 0 && results.events?.length === 0 && (
            <p className="px-2 py-6 text-center text-xs text-slate-400">
              No matches or leagues found for &ldquo;{debouncedQuery}&rdquo;.
            </p>
          )}

          {results.leagues?.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Leagues ({results.leagues.length})
              </div>
              <div className="space-y-1">
                {results.leagues.map((l) => (
                  <Link
                    key={l.id}
                    to={`/cate/${l.sport}/${l.slug}`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">{l.name}</span>
                    <span className="text-slate-400">{l.country}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {results.events?.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Matches ({results.events.length})
              </div>
              <div className="space-y-1">
                {results.events.map((ev) => (
                  <Link
                    key={ev.idEvent}
                    to={`/match/${ev.slug}`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                  >
                    <div>
                      <div className="font-medium text-slate-900 dark:text-white">{ev.strEvent}</div>
                      <div className="text-[11px] text-slate-400">{ev.strLeague}</div>
                    </div>
                    <span className="text-[11px] text-[var(--accent)] font-medium">{ev.dateEvent}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SearchModal;
