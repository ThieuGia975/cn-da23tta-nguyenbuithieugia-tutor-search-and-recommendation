(() => {
  let saved;
  try {
    saved = localStorage.getItem('tutorconnect.theme');
  } catch {}
  const theme =
    saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#201f34' : '#ffffff');
})();
