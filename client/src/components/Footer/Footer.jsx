import { useState } from "react";
import { Link } from "react-router";
import Container from "../container/Container";
import { useApp } from "../../context/AppContext";
import { useSiteSettings } from "../../hooks/useSiteSettings";

const FOOTER_LINKS = [
  { label: "Pricing", to: "/price" },
  { label: "Why Us?", to: "/why-us" },
  { label: "About Us", to: "/about-us" },
  { label: "FAQ", to: "/faq" },
  { label: "Contact Us", to: "/contact" },
  { label: "Privacy Policy", to: "/privacy-policy" },
  { label: "Refund Policy", to: "/refund-policy" },
];

function FooterBrand({ logoUrl, brand, showBrandText, tagline }) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          <img
            src={logoUrl}
            alt={brand}
            onError={() => setFailed(true)}
            className="h-7 w-auto max-w-[140px] object-contain"
          />
          {showBrandText && (
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              {brand}
            </span>
          )}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{tagline}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="text-sm font-bold text-slate-900 dark:text-white">{brand}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{tagline}</div>
    </div>
  );
}

const Footer = () => {
  const { theme } = useApp();
  const { brand, tagline, logoUrl, lightLogoUrl, showBrandText } = useSiteSettings();
  const activeLogoUrl =
    theme === "light" ? lightLogoUrl || logoUrl : logoUrl || lightLogoUrl;

  return (
    <footer className="border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#090d14] mt-16">
      <Container>
        <div className="flex flex-col gap-6 py-8 md:flex-row md:items-center md:justify-between">
          <FooterBrand
            key={activeLogoUrl}
            logoUrl={activeLogoUrl}
            brand={brand}
            showBrandText={showBrandText}
            tagline={tagline}
          />

          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-400">
            {FOOTER_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="hover:text-[var(--accent)] transition-colors"
              >
                {item.label}
              </Link>
            ))}
            <a
              href="https://streamshubtv.com/join"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--accent)] transition-colors"
            >
              Affiliate
            </a>
          </nav>
        </div>
      </Container>
    </footer>
  );
};

export default Footer;
