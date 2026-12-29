import { useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';
const key = 'tutorconnect.theme';
const event = 'tutorconnect:theme';
const preference = () => window.matchMedia('(prefers-color-scheme: dark)');
function explicit(): Theme | undefined {
  try {
    const value = localStorage.getItem(key);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    /* Storage can be blocked. The current tab still supports the toggle. */
  }
}
let override: Theme | undefined;
function apply(mode: Theme) {
  document.documentElement.dataset.theme = mode;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', mode === 'dark' ? '#201f34' : '#ffffff');
  window.dispatchEvent(new Event(event));
}
function sync() {
  apply(override ?? explicit() ?? (preference().matches ? 'dark' : 'light'));
}
window.addEventListener('storage', (e) => {
  if (e.key === key || e.key === null) {
    override = undefined;
    sync();
  }
});
preference().addEventListener('change', sync);
function subscribe(listener: () => void) {
  window.addEventListener(event, listener);
  return () => window.removeEventListener(event, listener);
}
const snapshot = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, snapshot) === 'dark';
  function change() {
    const next = dark ? 'light' : 'dark';
    try {
      localStorage.setItem(key, next);
      override = undefined;
    } catch {
      override = next;
    }
    apply(next);
  }
  return (
    <button
      className="tc-theme-toggle"
      type="button"
      aria-label="Chế độ tối"
      aria-pressed={dark}
      title={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      onClick={change}
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
          </>
        ) : (
          <path d="M20.8 15A9 9 0 0 1 9 3.2 9 9 0 1 0 20.8 15Z" />
        )}
      </svg>
    </button>
  );
}
