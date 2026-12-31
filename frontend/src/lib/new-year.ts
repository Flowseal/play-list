export function isNewYearSeason(date: Date) {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11 && day >= 15) || (month === 0 && day <= 15);
}

export function getNewYearState() {
  if (!isNewYearSeason(new Date())) return undefined;
  return document.hidden ? "paused" : "active";
}

export function subscribeToCalendar(notify: () => void) {
  let timer: number | undefined;

  function schedule() {
    window.clearTimeout(timer);
    if (document.hidden) return;
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
  }

  function refresh() {
    schedule();
    notify();
  }

  schedule();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
  };
}
