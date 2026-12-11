export function safeNextPath(value: string | null | undefined) {
  if (value?.startsWith("/app") && !/[\\\p{Cc}]/u.test(value)) {
    const { pathname, search, hash } = new URL(value, "https://findit.invalid");
    if (pathname === "/app" || pathname.startsWith("/app/")) return pathname + search + hash;
  }
  return "/app";
}
