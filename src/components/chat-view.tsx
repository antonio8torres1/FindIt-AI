"use client";

import { ArrowLeft, ArrowUp, Check, Send, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, failure, json, useData, usePostgres } from "@/lib/ui/api";
import type { Conversation, MatchCard, Message, Page, Profile } from "@/types/contracts";
import { LoadingState, NotificationSync, useActiveRefresh } from "./coordination-views";
import { Abuse } from "./report-views";
import { dateTime, Status, Workspace } from "./workspace";

type Outgoing = { clientMessageId: string; body: string };

export function Chat({ id }: { id: string }) {
  const { data: profile } = useData<Profile>("/profile");
  const { data: conversation, error, reload: reloadConversation } = useData<Conversation>("/conversations/" + encodeURIComponent(id));
  useActiveRefresh(reloadConversation);

  return <Workspace title="Conversación privada" section="Coordinación"
    action={<Link href={conversation ? "/app/matches/" + conversation.matchId : "/app/matches"} className="text-link">
      <ArrowLeft size={16} /> Volver a la coincidencia
    </Link>}>
    {profile && conversation && <NotificationSync userId={profile.id} reload={reloadConversation} />}
    {conversation
      ? <ChatContent conversation={conversation} userId={profile?.id} reloadConversation={reloadConversation} />
      : <LoadingState error={error} reload={reloadConversation} />}
  </Workspace>;
}

function ChatContent({ conversation, userId, reloadConversation }: {
  conversation: Conversation; userId?: string; reloadConversation: () => void;
}) {
  const path = "/conversations/" + conversation.id + "/messages";
  const { data, error, reload } = useData<Page<Message>>(path + "?limit=50");
  const [history, setHistory] = useState<{ items: Message[]; nextCursor: string | null }>();
  const [sent, setSent] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState<Outgoing>();
  const [sending, setSending] = useState(false);
  const [action, setAction] = useState<"confirm" | "cancel">();
  const [paging, setPaging] = useState(false);
  const [sendError, setSendError] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [pagingError, setPagingError] = useState<string>();
  const log = useRef<HTMLDivElement>(null);
  usePostgres("messages", "conversation_id=eq." + conversation.id, reload);

  const merged = new Map([...(history?.items ?? []), ...sent, ...(data?.items ?? [])].map((message) => [message.id, message]));
  const messages = [...merged.values()].sort((a, b) => {
    if (a.createdAt === b.createdAt) return a.id.localeCompare(b.id);
    return a.createdAt < b.createdAt ? -1 : 1;
  });
  const latest = messages.at(-1)?.id;
  const nextCursor = history ? history.nextCursor : data?.nextCursor;

  useEffect(() => {
    const panel = log.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [latest]);

  async function older() {
    if (!nextCursor) return;
    setPaging(true);
    setPagingError(undefined);
    const panel = log.current;
    const position = panel ? panel.scrollHeight - panel.scrollTop : 0;
    try {
      const page = await api<Page<Message>>(path + "?limit=50&cursor=" + encodeURIComponent(nextCursor));
      setHistory((prev) => ({ items: [...page.items, ...(prev?.items ?? [])], nextCursor: page.nextCursor }));
      requestAnimationFrame(() => { if (panel) panel.scrollTop = panel.scrollHeight - position; });
    } catch (error) {
      setPagingError(failure(error));
    } finally {
      setPaging(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    const outgoing = pending?.body === text ? pending : { clientMessageId: crypto.randomUUID(), body: text };
    setPending(outgoing);
    setSending(true);
    setSendError(undefined);
    try {
      const message = await api<Message>(path, json("POST", outgoing));
      setSent((items) => [...items.slice(-49), message]);
      setBody("");
      setPending(undefined);
      reload();
    } catch (error) {
      setSendError(failure(error));
      reloadConversation();
    } finally {
      setSending(false);
    }
  }

  async function update(next: "confirm" | "cancel") {
    setAction(next);
    setActionError(undefined);
    try {
      await api<MatchCard>("/matches/" + conversation.matchId + "/" + next, json("POST"));
    } catch (error) {
      setActionError(failure(error));
    } finally {
      setAction(undefined);
      reloadConversation();
    }
  }

  return <div className="form stack">
    <p className="notice inline"><ShieldCheck size={17} /> Coordinen en un punto público y verifiquen un detalle que no aparezca en los reportes.</p>
    {data ? <section className="panel stack" aria-label="Chat privado">
      <h2 className="detail-text">Mensajes con {conversation.otherDisplayName}</h2>
      {nextCursor && <div><button className="button button-outline button-small" disabled={paging} onClick={() => void older()}>
        <ArrowUp size={16} /> Cargar mensajes anteriores
      </button></div>}
      {pagingError && <Status error={pagingError} />}
      <div className="chat-log" ref={log} role="log" aria-label="Historial de mensajes" tabIndex={0}>
        {messages.length ? messages.map((message) => <article key={message.id} className={"bubble" + (message.senderId === userId ? " mine" : "")}>
          <p>{message.body}</p><time dateTime={message.createdAt}>{dateTime(message.createdAt)}</time>
        </article>) : <p className="muted">Aún no hay mensajes.</p>}
      </div>
      {!conversation.closedAt && <form className="stack" onSubmit={send}>
        <label className="field">Escribe un mensaje<textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={1000} required disabled={sending} /></label>
        {sendError && <Status error={sendError} />}
        <div><button className="button button-primary" disabled={sending || !body.trim()}>
          <Send size={16} /> {sendError && pending?.body === body.trim() ? "Reintentar envío" : "Enviar"}
        </button></div>
      </form>}
    </section> : <LoadingState error={error} reload={reload} />}
    <section className="panel stack">
      <h2>Entrega</h2>
      {conversation.closedAt ? <p className="notice" role="status">
        {conversation.myConfirmed && conversation.otherConfirmed ? "Ambas personas confirmaron la entrega." : "Conversación cerrada."}
      </p> : <>
        <p className="muted">{conversation.myConfirmed ? "Confirmaste la entrega. Falta la otra confirmación."
          : conversation.otherConfirmed ? "La otra persona ya confirmó la entrega." : "Confirma cuando el objeto se haya entregado."}</p>
        <div className="inline">
          {!conversation.myConfirmed && <button className="button button-primary" disabled={Boolean(action)} onClick={() => void update("confirm")}>
            <Check size={16} /> Confirmar entrega
          </button>}
          <details className="disclosure"><summary>Opciones de coordinación</summary>
            <button className="button button-danger" disabled={Boolean(action)} onClick={() => void update("cancel")}>Cancelar coordinación</button>
          </details>
        </div>
      </>}
      {actionError && <Status error={actionError} />}
    </section>
    <Abuse target={{ conversationId: conversation.id }} />
  </div>;
}
