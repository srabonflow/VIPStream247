import { Suspense, lazy } from "react";
import { createBrowserRouter } from "react-router";
import MainLayout from "../layout/MainLayout";

const Home = lazy(() => import("../pages/Home/Home"));
const CategoryPage = lazy(() => import("../pages/Category/CategoryPage"));
const MatchPage = lazy(() => import("../pages/Match/MatchPage"));
const PricingPage = lazy(() => import("../pages/Pricing/PricingPage"));
const ChannelsPage = lazy(() => import("../pages/Channels/ChannelsPage"));
const AccountPage = lazy(() => import("../pages/Account/AccountPage"));
const AuthPage = lazy(() => import("../pages/Auth/AuthPage"));
const InfoPage = lazy(() => import("../pages/Info/InfoPage"));
const ContactPage = lazy(() => import("../pages/Contact/ContactPage"));
const NotFoundPage = lazy(() => import("../pages/NotFound/NotFoundPage"));

const DashboardLayout = lazy(() => import("../layout/DashboardLayout"));
const OverviewPage = lazy(() => import("../pages/Dashboard/OverviewPage"));
const MatchesPage = lazy(() => import("../pages/Dashboard/MatchesPage"));
const CategoriesPage = lazy(() => import("../pages/Dashboard/CategoriesPage"));
const LeaguesPage = lazy(() => import("../pages/Dashboard/LeaguesPage"));
const StreamsPage = lazy(() => import("../pages/Dashboard/StreamsPage"));
const PricingManagePage = lazy(() => import("../pages/Dashboard/PricingManagePage"));
const UsersPage = lazy(() => import("../pages/Dashboard/UsersPage"));
const ContactsPage = lazy(() => import("../pages/Dashboard/ContactsPage"));
const SettingsPage = lazy(() => import("../pages/Dashboard/SettingsPage"));

function RouteFallback() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <div className="h-64 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] animate-pulse" />
    </div>
  );
}

const withSuspense = (el) => <Suspense fallback={<RouteFallback />}>{el}</Suspense>;

const router = createBrowserRouter([
  {
    path: "/",
    element: <MainLayout />,
    children: [
      { index: true, element: withSuspense(<Home />) },
      { path: "cate/:sport", element: withSuspense(<CategoryPage />) },
      { path: "cate/:sport/:leagueSlug", element: withSuspense(<CategoryPage />) },
      { path: "match/:slug", element: withSuspense(<MatchPage />) },
      { path: "price", element: withSuspense(<PricingPage />) },
      { path: "channels", element: withSuspense(<ChannelsPage />) },
      { path: "account", element: withSuspense(<AccountPage />) },
      { path: "auth/login", element: withSuspense(<AuthPage mode="login" />) },
      { path: "auth/register", element: withSuspense(<AuthPage mode="register" />) },
      { path: "auth/forgot", element: withSuspense(<AuthPage mode="forgot" />) },
      { path: "auth/reset", element: withSuspense(<AuthPage mode="reset" />) },
      { path: "why-us", element: withSuspense(<InfoPage pageKey="why-us" />) },
      { path: "about-us", element: withSuspense(<InfoPage pageKey="about-us" />) },
      { path: "faq", element: withSuspense(<InfoPage pageKey="faq" />) },
      { path: "contact", element: withSuspense(<ContactPage />) },
      { path: "privacy-policy", element: withSuspense(<InfoPage pageKey="privacy-policy" />) },
      { path: "refund-policy", element: withSuspense(<InfoPage pageKey="refund-policy" />) },
      { path: "*", element: withSuspense(<NotFoundPage />) },
    ],
  },
  {
    path: "/dashboard",
    element: withSuspense(<DashboardLayout />),
    children: [
      { index: true, element: withSuspense(<OverviewPage />) },
      { path: "matches", element: withSuspense(<MatchesPage />) },
      { path: "categories", element: withSuspense(<CategoriesPage />) },
      { path: "leagues", element: withSuspense(<LeaguesPage />) },
      { path: "streams", element: withSuspense(<StreamsPage />) },
      { path: "pricing", element: withSuspense(<PricingManagePage />) },
      { path: "users", element: withSuspense(<UsersPage />) },
      { path: "contacts", element: withSuspense(<ContactsPage />) },
      { path: "settings", element: withSuspense(<SettingsPage />) },
    ],
  },
]);

export default router;
