import "server-only";

import { z } from "zod";
import {
  matchStatuses, type Conversation, type Decision, type MatchCard, type MatchStatus, type Message, type Notification, type Profile,
} from "@/types/contracts";
import { HttpError, page, pagination, readJson, required, result, unwrap, uuid, type Context } from "./http";
import { reportCard, reportCardFields, type ReportRow } from "./reports";

const matchFields = "id,lost_report_id,found_report_id,lost_owner_id,found_owner_id,score,reasons,status,lost_decision,found_decision,lost_confirmed_at,found_confirmed_at,created_at";
const notificationFields = "id,type,entity_id,created_at,read_at";
const messageFields = "id,conversation_id,sender_id,client_message_id,body,created_at";
const profileFields = "id,display_name,created_at";

type MatchRow = {
  id: string; lost_report_id: string; found_report_id: string; lost_owner_id: string; found_owner_id: string;
  score: number; reasons: string[]; status: MatchStatus; lost_decision: Decision; found_decision: Decision;
  lost_confirmed_at: string | null; found_confirmed_at: string | null; created_at: string;
};

type MessageRow = {
  id: string; conversation_id: string; sender_id: string; client_message_id: string; body: string; created_at: string;
};

type NotificationRow = {
  id: string; type: Notification["type"]; entity_id: string; created_at: string; read_at: string | null;
};

type ProfileRow = { id: string; display_name: string; created_at: string };
type ConversationRow = { id: string; match_id: string; created_at: string; closed_at: string | null };

function matchSides(row: MatchRow, actor: string) {
  const lost = row.lost_owner_id === actor;
  if (!lost && row.found_owner_id !== actor) throw new HttpError(404);
  return {
    ownReportId: lost ? row.lost_report_id : row.found_report_id,
    otherReportId: lost ? row.found_report_id : row.lost_report_id,
    otherOwnerId: lost ? row.found_owner_id : row.lost_owner_id,
    myDecision: lost ? row.lost_decision : row.found_decision,
    otherDecision: lost ? row.found_decision : row.lost_decision,
    myConfirmed: Boolean(lost ? row.lost_confirmed_at : row.found_confirmed_at),
    otherConfirmed: Boolean(lost ? row.found_confirmed_at : row.lost_confirmed_at),
  };
}

async function matchCards({ db, actor }: Context, rows: MatchRow[]) {
  const sides = rows.map((row) => matchSides(row, actor.id));
  if (!rows.length) return [];
  const reportIds = [...new Set(sides.flatMap((side) => [side.ownReportId, side.otherReportId]))];
  const [reportResponse, conversationResponse] = await Promise.all([
    db.from("reports").select(reportCardFields).in("id", reportIds),
    db.from("conversations").select("id,match_id").in("match_id", rows.map((row) => row.id))
      .or(`lost_owner_id.eq.${actor.id},found_owner_id.eq.${actor.id}`),
  ]);
  const reports = new Map((unwrap(reportResponse) as ReportRow[]).map((row) => [row.id, row]));
  const conversations = new Map(unwrap<Pick<ConversationRow, "id" | "match_id">[]>(conversationResponse).map((row) => [row.match_id, row.id]));

  return rows.map((row, i): MatchCard => {
    const side = sides[i];
    const own = required(reports.get(side.ownReportId) ?? null);
    const other = required(reports.get(side.otherReportId) ?? null);
    return {
      id: row.id,
      ownReport: reportCard(own, actor.id),
      otherReport: reportCard(other, actor.id),
      score: Number(row.score),
      reasons: row.reasons,
      status: row.status,
      myDecision: side.myDecision,
      otherDecision: side.otherDecision,
      myConfirmed: side.myConfirmed,
      otherConfirmed: side.otherConfirmed,
      conversationId: conversations.get(row.id) ?? null,
      createdAt: row.created_at,
    };
  });
}

export async function listMatches(context: Context, url: URL) {
  const { db, actor } = context;
  const status = z.enum(matchStatuses).optional().parse(url.searchParams.get("status") ?? undefined);
  const { limit, position } = pagination(url);
  let query = db.from("matches").select(matchFields)
    .or(`lost_owner_id.eq.${actor.id},found_owner_id.eq.${actor.id}`)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (status) query = query.eq("status", status);
  if (position) query = query.or(position);
  const rows = unwrap(await query) as MatchRow[];
  const cards = await matchCards(context, rows.slice(0, limit));
  const byId = new Map(cards.map((card) => [card.id, card]));
  return result(page(rows, limit, (row) => required(byId.get(row.id) ?? null)));
}

async function readMatch({ db, actor }: Context, id: string) {
  return required(unwrap(await db.from("matches").select(matchFields).eq("id", id)
    .or(`lost_owner_id.eq.${actor.id},found_owner_id.eq.${actor.id}`).maybeSingle())) as MatchRow;
}

export async function getMatch(context: Context, id: string) {
  const [card] = await matchCards(context, [await readMatch(context, id)]);
  return result(card);
}

const decisionSchema = z.strictObject({ decision: z.enum(["accepted", "rejected"]) });

export async function actOnMatch(context: Context, request: Request, id: string, action: "decision" | "cancel" | "confirm") {
  const { db, actor } = context;
  const args = { p_actor_id: actor.id, p_match_id: id };
  let row: MatchRow;
  if (action === "decision") {
    const input = await readJson(request, decisionSchema);
    row = unwrap(await db.rpc("decide_match", { ...args, p_decision: input.decision })) as MatchRow;
  } else {
    row = unwrap(await db.rpc(action === "confirm" ? "confirm_recovery" : "cancel_match", args)) as MatchRow;
  }
  const [card] = await matchCards(context, [row]);
  return result(card);
}

async function readConversation({ db, actor }: Context, id: string) {
  return required(unwrap<ConversationRow | null>(await db.from("conversations").select("id,match_id,created_at,closed_at")
    .eq("id", id).or(`lost_owner_id.eq.${actor.id},found_owner_id.eq.${actor.id}`).maybeSingle()));
}

export async function getConversation(context: Context, id: string) {
  const conversation = await readConversation(context, id);
  const match = await readMatch(context, conversation.match_id);
  const side = matchSides(match, context.actor.id);
  const other = unwrap<Pick<ProfileRow, "display_name"> | null>(await context.db.from("profiles").select("display_name").eq("id", side.otherOwnerId).maybeSingle());
  const alias = other?.display_name ?? await getAccountAlias(context, side.otherOwnerId);
  const dto: Conversation = {
    id: conversation.id,
    matchId: conversation.match_id,
    otherDisplayName: alias,
    createdAt: conversation.created_at,
    closedAt: conversation.closed_at,
    myConfirmed: side.myConfirmed,
    otherConfirmed: side.otherConfirmed,
  };
  return result(dto);
}

function toMessage(row: MessageRow): Message {
  return { id: row.id, conversationId: row.conversation_id, senderId: row.sender_id, clientMessageId: row.client_message_id, body: row.body, createdAt: row.created_at };
}

export async function listMessages(context: Context, url: URL, id: string) {
  await readConversation(context, id);
  const { limit, position } = pagination(url);
  let query = context.db.from("messages").select(messageFields).eq("conversation_id", id)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (position) query = query.or(position);
  return result(page(unwrap(await query) as MessageRow[], limit, toMessage));
}

const messageSchema = z.strictObject({ clientMessageId: uuid, body: z.string().trim().min(1).max(1000) });

export async function sendMessage(context: Context, request: Request, id: string) {
  const input = await readJson(request, messageSchema);
  const row = unwrap(await context.db.rpc("send_message", {
    p_actor_id: context.actor.id,
    p_conversation_id: id,
    p_client_message_id: input.clientMessageId,
    p_body: input.body,
  })) as MessageRow;
  return result(toMessage(row), 201);
}

function toNotification(row: NotificationRow): Notification {
  return { id: row.id, type: row.type, entityId: row.entity_id, createdAt: row.created_at, readAt: row.read_at };
}

export async function listNotifications({ db, actor }: Context, url: URL) {
  const { limit, position } = pagination(url);
  const unread = z.enum(["true", "false"]).nullable().parse(url.searchParams.get("unread"));
  let query = db.from("notifications").select(notificationFields).eq("user_id", actor.id)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (unread === "true") query = query.is("read_at", null);
  if (position) query = query.or(position);
  return result(page(unwrap(await query) as NotificationRow[], limit, toNotification));
}

export async function readNotification({ db, actor }: Context, id: string) {
  const updated = unwrap(await db.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", actor.id).is("read_at", null).select(notificationFields).maybeSingle());
  const row = updated ?? required(unwrap(await db.from("notifications").select(notificationFields)
    .eq("id", id).eq("user_id", actor.id).maybeSingle()));
  return result(toNotification(row as NotificationRow));
}

function toProfile(row: ProfileRow): Profile {
  return { id: row.id, displayName: row.display_name, createdAt: row.created_at };
}

const displayName = z.string().trim().min(2).max(60).regex(/^[\p{L}][\p{L}\p{M}\p{N} .’'-]*$/u)
  .refine((name) => name.replace(/\D/g, "").length < 8);
const profileSchema = z.strictObject({ displayName });

function accountAlias(value: unknown) {
  const name = displayName.safeParse(value);
  return name.success ? name.data : "Miembro de FindIt";
}

async function getAccountAlias({ db }: Context, id: string) {
  const { data } = await db.auth.admin.getUserById(id);
  return accountAlias(data.user?.user_metadata.display_name);
}

export async function getProfile({ db, actor }: Context) {
  const existing = unwrap<ProfileRow | null>(await db.from("profiles").select(profileFields).eq("id", actor.id).maybeSingle());
  if (existing) return result(toProfile(existing));

  unwrap(await db.from("profiles").upsert({
    id: actor.id, display_name: accountAlias(actor.user_metadata.display_name),
  }, { onConflict: "id", ignoreDuplicates: true }));
  const profile = required(unwrap<ProfileRow | null>(await db.from("profiles").select(profileFields).eq("id", actor.id).maybeSingle()));
  return result(toProfile(profile));
}

export async function updateProfile({ db, actor }: Context, request: Request) {
  const { displayName } = await readJson(request, profileSchema);
  const row = required(unwrap<ProfileRow | null>(await db.from("profiles")
    .upsert({ id: actor.id, display_name: displayName }).select(profileFields).single()));
  return result(toProfile(row));
}

const abuseSchema = z.strictObject({
  reportId: uuid.optional(),
  conversationId: uuid.optional(),
  reason: z.string().trim().min(3).max(500),
}).refine((input) => Boolean(input.reportId) !== Boolean(input.conversationId));

export async function reportAbuse(context: Context, request: Request) {
  const { db, actor } = context;
  const { reportId, conversationId, reason } = await readJson(request, abuseSchema);
  if (reportId) {
    required(unwrap(await db.from("reports").select("id").eq("id", reportId)
      .or(`owner_id.eq.${actor.id},status.eq.active`).maybeSingle()));
  }
  if (conversationId) await readConversation(context, conversationId);
  unwrap(await db.rpc("consume_rate_limit", {
    p_actor_id: actor.id, p_action: "abuse", p_limit: 10, p_window_seconds: 86400,
  }));
  const row = required(unwrap<{ id: string } | null>(await db.from("abuse_reports").insert({
    reporter_id: actor.id,
    target_report_id: reportId ?? null,
    target_conversation_id: conversationId ?? null,
    reason,
  }).select("id").single()));
  return result({ id: row.id }, 201);
}
