import {
  APP_VIEWS,
  getAppViewHref,
  type AppView,
} from "../lib/appNavigation";

const VIEW_LABELS: Record<AppView, string> = {
  dashboard: "Dashboard",
  insights: "Insights",
  assistant: "AI Assistant",
};

function ViewIcon({ view }: { view: AppView }) {
  if (view === "dashboard") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    );
  }

  if (view === "insights") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 19.5h16M6.5 16V11m5 5V5m5 11v-7" />
        <circle cx="6.5" cy="9" r="1" />
        <circle cx="11.5" cy="3" r="1" />
        <circle cx="16.5" cy="7" r="1" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
    </svg>
  );
}

export default function PrimaryNavigation({
  activeView,
  className,
}: {
  activeView: AppView;
  className: string;
}) {
  return (
    <nav className={`primary-nav ${className}`} aria-label="Primary navigation">
      {APP_VIEWS.map((view) => (
        <a
          className={`primary-nav-link${activeView === view ? " is-active" : ""}`}
          href={getAppViewHref(view)}
          aria-current={activeView === view ? "page" : undefined}
          key={view}
        >
          <ViewIcon view={view} />
          <span>{VIEW_LABELS[view]}</span>
        </a>
      ))}
    </nav>
  );
}
