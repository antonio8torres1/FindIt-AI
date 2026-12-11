export function reportLink(type: "lost" | "found", member = false) {
  const target = "/app/reports/new?type=" + type;
  return member ? target : "/login?next=" + encodeURIComponent(target);
}
