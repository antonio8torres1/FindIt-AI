import { authenticate, errorResult, HttpError, uuid, type Context } from "@/lib/server/http";
import { archiveReport, createReport, editReport, getReport, getReportImage, listReports } from "@/lib/server/reports";
import {
  actOnMatch, getConversation, getMatch, getProfile, listMatches, listMessages,
  listNotifications, readNotification, reportAbuse, sendMessage, updateProfile,
} from "@/lib/server/coordination";
import { processReport } from "@/lib/server/processing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function requireId(id: string | undefined) {
  const parsed = uuid.safeParse(id);
  if (!parsed.success) throw new HttpError(404);
  return parsed.data;
}

function read(context: Context, url: URL, path: string[]) {
  const [scope, id, action] = path;
  if (path.length > 3) throw new HttpError(404);

  switch (scope) {
    case "profile": if (!id) return getProfile(context); break;
    case "reports":
      if (!id || (id === "mine" && !action)) return listReports(context, url, Boolean(id));
      if (action === "image") return getReportImage(context, requireId(id));
      if (!action) return getReport(context, requireId(id));
      break;
    case "matches":
      if (!id) return listMatches(context, url);
      if (!action) return getMatch(context, requireId(id));
      break;
    case "conversations":
      if (action === "messages") return listMessages(context, url, requireId(id));
      if (!action) return getConversation(context, requireId(id));
      break;
    case "notifications":
      if (!id) return listNotifications(context, url);
      break;
  }
  throw new HttpError(404);
}

function write(context: Context, request: Request, path: string[]) {
  const [scope, id, action] = path;
  if (path.length > 3) throw new HttpError(404);
  if (request.method === "PATCH") {
    if (scope === "profile" && !id) return updateProfile(context, request);
    if (scope === "reports" && !action) return editReport(context, request, requireId(id));
    throw new HttpError(404);
  }

  switch (scope) {
    case "reports":
      if (!id) return createReport(context, request);
      if (action === "archive") return archiveReport(context, requireId(id));
      if (action === "process") return processReport(context, requireId(id));
      break;
    case "matches":
      if (action === "decision" || action === "confirm" || action === "cancel") {
        return actOnMatch(context, request, requireId(id), action);
      }
      break;
    case "conversations":
      if (action === "messages") return sendMessage(context, request, requireId(id));
      break;
    case "notifications":
      if (action === "read") return readNotification(context, requireId(id));
      break;
    case "abuse":
      if (!id) return reportAbuse(context, request);
      break;
  }
  throw new HttpError(404);
}

async function handle(request: Request, route: { params: Promise<{ path: string[] }> }) {
  const startedAt = performance.now();
  const requestId = crypto.randomUUID();
  const { path } = await route.params;
  let response: Response;
  try {
    const context = await authenticate(request);
    response = await (request.method === "GET" ? read(context, new URL(request.url), path) : write(context, request, path));
  } catch (error) {
    response = errorResult(error);
  }
  response.headers.set("X-Request-Id", requestId);
  const scope = ["profile", "reports", "matches", "conversations", "notifications", "abuse"].find((item) => item === path[0]) ?? "unknown";
  if (request.method !== "GET" || response.status >= 500) {
    console.info(JSON.stringify({ request_id: requestId, action: `${request.method} ${scope}`, duration_ms: Math.round(performance.now() - startedAt), status: response.status }));
  }
  return response;
}

export { handle as GET, handle as POST, handle as PATCH };
