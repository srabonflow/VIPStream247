import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useApp } from "../../context/AppContext";
import { useAxiosSecure } from "../../hooks/useAxiosSecure";
import { useSiteSettings } from "../../hooks/useSiteSettings";
import { buildAffiliateUrl, recordSelectedPlan } from "../../utils/checkoutUrl";

export const DEFAULT_PRICING_HIGHLIGHTS = [
  "Monthly Premium Pass: 24/7 Free Customer Support",
  "Instant Account Activation",
  "Access to Over 50+ Sports Channels in One Place",
  "Pay-Per-View (PPV) Events",
  "No Geo-restriction",
  "Easy Access",
];

export const PricingHighlights = ({ className = "" }) => {
  const { settings, isLoading } = useSiteSettings();
  const rawHighlights = settings?.pricingContent?.highlights;
  const highlights =
    Array.isArray(rawHighlights) && rawHighlights.length > 0
      ? rawHighlights
      : DEFAULT_PRICING_HIGHLIGHTS;

  if (isLoading) {
    return (
      <div
        className={`rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-4 space-y-2.5 animate-pulse ${className}`}
      >
        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-white/10" />
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-3.5 w-full rounded bg-slate-200 dark:bg-white/5" />
        ))}
      </div>
    );
  }

  if (highlights.length === 0) return null;

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-4 shadow-sm ${className}`}
    >
      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
        What&apos;s Included
      </h2>
      <div className="space-y-2.5">
        {highlights.map((item, idx) => (
          <p
            key={idx}
            className="flex items-start gap-2.5 text-xs leading-snug text-slate-700 dark:text-slate-200"
          >
            <span className="mt-[2px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-xs font-bold">
              ✓
            </span>
            <span>{item}</span>
          </p>
        ))}
      </div>
    </div>
  );
};

const DEFAULT_PRICING_CONTENT = {
  heading: "Select plan",
  description:
    "Watch RODEO, NFL, NCA, MLB, NHL, NBA, SOCCER, FIGHT, RUGBY, RACING, AWARD, COMIC & More!",
  highlights: DEFAULT_PRICING_HIGHLIGHTS,
  trustLine1: "Complete this purchase through our partner service - KLIKOMICS",
  trustLine2: "No Rebill: One-time payment, no auto-renewal.",
  trustLine3: "Instant Activation! Check Your Email Inbox For Stream Access Details.",
};

const PricingPlan = ({
  isModal = false,
  onClose,
  heading,
  description,
}) => {
  const { user } = useApp();
  const axiosSecure = useAxiosSecure();
  const { settings, isLoading } = useSiteSettings();
  const navigate = useNavigate();

  const [checkoutNotice, setCheckoutNotice] = useState({ type: "", text: "" });
  const [redirectUrl, setRedirectUrl] = useState("");
  const [isExtendingEarly, setIsExtendingEarly] = useState(false);

  const plans = settings?.pricingPlans || [];
  const affiliateConfig = settings?.affiliateConfig || {};
  const pricingContent = {
    ...DEFAULT_PRICING_CONTENT,
    ...(settings?.pricingContent || {}),
  };
  const effectiveHeading = heading || pricingContent.heading || DEFAULT_PRICING_CONTENT.heading;
  const effectiveDescription =
    description || pricingContent.description || DEFAULT_PRICING_CONTENT.description;

  useEffect(() => {
    const onPageShow = (e) => {
      if (e.persisted) setRedirectUrl("");
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (!redirectUrl) return undefined;
    const timer = setTimeout(() => {
      window.location.assign(redirectUrl);
    }, 1200);
    return () => clearTimeout(timer);
  }, [redirectUrl]);

  useEffect(() => {
    if (!isModal) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && onClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModal, onClose]);

  const handlePlanClick = (e, plan) => {
    e.preventDefault();
    setCheckoutNotice({ type: "", text: "" });

    const token = localStorage.getItem("centgo_token");
    if (!user || !token) {
      if (onClose) onClose();
      navigate("/auth/register?next=/price");
      return;
    }

    const subEnd = user?.planExpiresAt ? new Date(user.planExpiresAt) : null;
    const isGenuinelyActive = Boolean(
      user?.hasPass && (!subEnd || subEnd > new Date())
    );

    const paymentUrl = buildAffiliateUrl(plan, user.email, affiliateConfig);
    if (!paymentUrl) {
      setCheckoutNotice({
        type: "error",
        text: "Checkout URL is not configured yet. Please set the Affiliate Base URL in Admin Dashboard → Pricing Plans.",
      });
      return;
    }

    recordSelectedPlan(axiosSecure, plan);
    setIsExtendingEarly(isGenuinelyActive);
    setRedirectUrl(paymentUrl);
  };

  if (isLoading) {
    const skeleton = (
      <div className="w-full max-w-[440px] mx-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-3 animate-pulse">
        <div className="space-y-1.5">
          <div className="h-5 w-36 rounded bg-slate-200 dark:bg-white/10" />
          <div className="h-3 w-64 rounded bg-slate-200 dark:bg-white/10" />
        </div>
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-20 rounded-xl bg-slate-200 dark:bg-white/5" />
        ))}
      </div>
    );

    if (isModal) {
      return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          {skeleton}
        </div>
      );
    }
    return skeleton;
  }

  const planCardsContent = (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-3.5 sm:p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2.5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold mb-0.5 text-slate-900 dark:text-white">
            {effectiveHeading}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-300 leading-snug">
            {effectiveDescription}
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/20 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0 text-xs"
          >
            ✕
          </button>
        )}
      </div>

      {user?.hasPass && (
        <div className="mt-3 rounded-lg border border-[var(--accent)]/20 bg-[var(--accent)]/10 px-3 py-2 text-xs font-medium text-slate-800 dark:text-[var(--accent)]">
          Active plan: {user.plan}
          {user.planExpiresAt
            ? ` (expires ${new Date(user.planExpiresAt).toISOString().slice(0, 10)})`
            : ""}
        </div>
      )}

      {checkoutNotice.text && (
        <div
          className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
            checkoutNotice.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-400"
              : "border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--accent)]"
          }`}
        >
          {checkoutNotice.text}
        </div>
      )}

      {plans.length === 0 ? (
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-white/10 p-8 text-center text-sm text-slate-400">
          No pricing plans configured yet.
        </div>
      ) : (
        <div className="flex flex-col gap-2 mt-3">
          {plans.map((plan) => {
            const badgeText = plan.badge || plan.tagline;
            const duration = Number(plan.durationDays ?? plan.duration) || 30;
            const price = Number(plan.price ?? plan.offerPrice ?? 0);
            const originalPrice = plan.originalPrice ?? plan.regularPrice ?? null;
            const deviceLimit = Math.max(1, Number(plan.deviceLimit) || 1);
            const discountPct =
              plan.discount ||
              (originalPrice && Number(originalPrice) > price
                ? Math.round(((Number(originalPrice) - price) / Number(originalPrice)) * 100)
                : null);
            const defaultFeatures = [
              "Access to Live Games, Events & Comics",
              "Devices: •Smart Phone •TAB •Computer",
            ];
            const features =
              Array.isArray(plan.features) && plan.features.length > 0
                ? plan.features
                : defaultFeatures;

            return (
              <div
                key={plan.id || plan._id}
                role="button"
                tabIndex={0}
                onClick={(e) => handlePlanClick(e, plan)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handlePlanClick(e, plan);
                  }
                }}
                className="group relative px-3 py-2 sm:px-3.5 sm:py-2.5 border border-[var(--accent)]/25 rounded-xl flex items-center justify-between transition-all duration-300 hover:border-[var(--accent)] hover:bg-[var(--accent)]/5 hover:shadow-sm cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                {badgeText && (
                  <div className="absolute -top-2 right-2.5 z-10">
                    <div className="px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-slate-950 bg-[var(--accent)] rounded-sm">
                      {badgeText}
                    </div>
                  </div>
                )}

                {/* Left content */}
                <div className="relative z-10 flex-1 space-y-1 pr-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="text-sm sm:text-base font-bold text-[var(--accent)]">
                      {plan.name || plan.label}
                    </h2>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)]">
                      {duration} Days
                    </span>
                  </div>

                  <p className="flex items-center text-xs text-slate-700 dark:text-slate-100">
                    <svg
                      className="w-3.5 h-3.5 mr-1.5 text-[var(--accent)] shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                    {deviceLimit} Device{deviceLimit > 1 ? "s" : ""}
                  </p>

                  {features.map((feature, i) => (
                    <p
                      key={i}
                      className="flex items-center text-xs text-slate-700 dark:text-slate-100"
                    >
                      <svg
                        className="w-3.5 h-3.5 mr-1.5 text-[var(--accent)] shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      {feature}
                    </p>
                  ))}
                </div>

                {/* Right content */}
                <div className="text-right shrink-0">
                  {originalPrice && Number(originalPrice) > price && (
                    <p className="line-through text-[11px] text-slate-400">
                      ${Number(originalPrice).toFixed(2)}
                    </p>
                  )}
                  <p className="text-base sm:text-lg font-extrabold text-[var(--accent)]">
                    ${price.toFixed(2)}
                  </p>
                  {discountPct ? (
                    <div className="mt-0.5 inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-semibold">
                      Save {discountPct}%
                    </div>
                  ) : plan.saveAmount ? (
                    <div className="mt-0.5 inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-semibold">
                      Save ${Number(plan.saveAmount).toFixed(2)}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Trust lines */}
      <div className="mt-3 text-xs space-y-1.5 text-slate-600 dark:text-slate-200">
        {pricingContent.trustLine1 && (
          <p className="flex items-start gap-2 text-[#22c55e]">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#22c55e]/15">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span className="font-semibold">{pricingContent.trustLine1}</span>
          </p>
        )}
        {pricingContent.trustLine2 && (
          <p className="flex items-start gap-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#22c55e]/15 text-[#22c55e]">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </span>
            <span>{pricingContent.trustLine2}</span>
          </p>
        )}
        {pricingContent.trustLine3 && (
          <p className="flex items-start gap-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#22c55e]/15 text-[#22c55e]">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </span>
            <span>{pricingContent.trustLine3}</span>
          </p>
        )}
      </div>

      {!user && (
        <div className="mt-3 p-2.5 rounded-lg bg-[var(--accent)]/10 border border-[var(--accent)]/20 text-xs text-[var(--accent)] flex items-center justify-between flex-wrap gap-2">
          <span>Sign up or log in to choose a plan and start streaming.</span>
          <Link
            to="/auth/register?next=/price"
            onClick={() => onClose && onClose()}
            className="underline font-semibold hover:opacity-80"
          >
            Sign up now
          </Link>
        </div>
      )}

      {redirectUrl && (
        <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#090e1a] px-4 text-center text-white">
          <div className="relative mb-5 flex h-20 w-24 items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-orange-500/15 blur-xl" />
            <div
              style={{ animation: "fly-trail 1.4s ease-in-out infinite" }}
              className="mr-1 flex flex-col items-end gap-1.5"
            >
              <span className="h-0.5 w-6 rounded-full bg-orange-400/80" />
              <span className="h-0.5 w-4 rounded-full bg-orange-400/50" />
              <span className="h-0.5 w-2.5 rounded-full bg-orange-400/30" />
            </div>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              style={{ animation: "fly-glide 1.4s ease-in-out infinite" }}
              className="relative h-10 w-10 text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.45)]"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
              />
            </svg>
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            Redirecting you...
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
            Please wait while we take you to your destination.
          </p>
          {isExtendingEarly && (
            <p className="mt-1 text-xs text-[var(--accent)]">
              Extending early: your remaining days will be added to the new plan.
            </p>
          )}
          <p className="mt-4 text-xs sm:text-sm text-slate-400">
            If you are not redirected,{" "}
            <a href={redirectUrl} className="font-semibold text-orange-400 hover:underline">
              click here
            </a>
            .
          </p>
          <button
            type="button"
            onClick={() => setRedirectUrl("")}
            className="mt-5 rounded-full border border-white/15 px-4 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Back to plans
          </button>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-[440px] my-auto rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {planCardsContent}
        </div>
      </div>
    );
  }

  return planCardsContent;
};

export default PricingPlan;
