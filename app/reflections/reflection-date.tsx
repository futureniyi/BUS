export function ReflectionDate({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>Date unavailable</span>;
  // Explicit UTC keeps server/client output identical; the zone is visible.
  const label = new Intl.DateTimeFormat("en", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }).format(date);
  return <time dateTime={value}>{label} UTC</time>;
}
