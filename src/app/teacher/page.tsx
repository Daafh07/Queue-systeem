"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

type TicketStatus = "waiting" | "called" | "served" | "skipped" | "absent" | "cancelled";

interface ScheduledBreak {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: "scheduled" | "active" | "completed";
}

interface TicketView {
  id: string;
  studentId: string;
  studentName: string;
  sequenceNumber: number;
  topic: string;
  note: string;
  status: TicketStatus;
  resolutionNote: string;
  createdAt: string;
}

interface QueueSnapshotResponse {
  queue: {
    id: string;
    title: string;
    context: string;
    teacherName: string;
    location: string;
    announcement: string;
    status: "open" | "paused" | "closed";
    mode: "active" | "break";
    scheduledBreaks: ScheduledBreak[];
  };
  tickets: TicketView[];
  currentTicket: TicketView | null;
  nextBreak: ScheduledBreak | null;
  averageServiceMinutes: number;
  shareUrl: string;
  counts: {
    total: number;
    waiting: number;
    served: number;
    skipped: number;
    absent: number;
    cancelled: number;
  };
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("nl-NL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getDefaultBreakStart(): string {
  const date = new Date(Date.now() + 30 * 60_000);
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

function statusClass(status: TicketStatus): string {
  if (status === "served") return "good";
  if (status === "waiting" || status === "called" || status === "skipped") return "warn";
  return "danger";
}

export default function TeacherPage() {
  const router = useRouter();
  const pathname = usePathname();
  const [teacherToken, setTeacherToken] = useState("dev-teacher-token");
  const [queueId, setQueueId] = useState(() => {
    if (typeof window === "undefined") {
      return "ict-helpdesk";
    }

    return new URLSearchParams(window.location.search).get("queueId") ?? "ict-helpdesk";
  });
  const [title, setTitle] = useState("HBO ICT hulpqueue");
  const [teacherName, setTeacherName] = useState("Docent Van Dijk");
  const [location, setLocation] = useState("Lokaal B2.14");
  const [context] = useState("Vragen over databases, code reviews en projectblokkades.");
  const [announcement, setAnnouncement] = useState("Neem je laptop open en je opdracht erbij.");
  const [breakLabel, setBreakLabel] = useState("Lunchpauze");
  const [breakStartsAt, setBreakStartsAt] = useState(getDefaultBreakStart);
  const [breakDurationMinutes, setBreakDurationMinutes] = useState(15);
  const [resolutionNote, setResolutionNote] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [snapshot, setSnapshot] = useState<QueueSnapshotResponse | null>(null);
  const [isSetupCollapsed, setIsSetupCollapsed] = useState(false);
  const [canToggleSetup, setCanToggleSetup] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    params.set("queueId", queueId);
    const nextUrl = `${pathname}?${params.toString()}`;
    const currentUrl = `${pathname}${window.location.search}`;

    if (nextUrl !== currentUrl) {
      router.replace(nextUrl, { scroll: false });
    }
  }, [pathname, queueId, router]);

  const authHeaders = useMemo(() => {
    const headers = new Headers();
    if (teacherToken.trim()) {
      headers.set("authorization", `Bearer ${teacherToken.trim()}`);
    }
    return headers;
  }, [teacherToken]);

  const fetchQueue = useCallback(async (showMessage = false) => {
    const response = await fetch(`/api/queues/${queueId}`, { headers: authHeaders });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue ophalen mislukt.");
      return;
    }

    setSnapshot(payload);
    if (showMessage) {
      setStatusMessage("Queue bijgewerkt.");
    }
  }, [authHeaders, queueId]);

  async function openQueue() {
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch("/api/queues", {
      method: "POST",
      headers,
      body: JSON.stringify({
        queueId,
        title,
        context,
        teacherName,
        location,
        announcement,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue openen mislukt.");
      return;
    }

    await fetchQueue();
    setCanToggleSetup(true);
    setIsSetupCollapsed(true);
    setStatusMessage(`Queue ${payload.queue.title} geopend.`);
  }

  async function saveQueueDetails() {
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch(`/api/queues/${queueId}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        title,
        context,
        teacherName,
        location,
        announcement,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue bijwerken mislukt.");
      return;
    }

    await fetchQueue();
    setStatusMessage("Queue details opgeslagen.");
  }

  async function callNext() {
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch(`/api/queues/${queueId}/call-next`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Volgend nummer oproepen mislukt.");
      return;
    }

    await fetchQueue();
    setStatusMessage(
      payload.calledTicket
        ? `Nummer ${payload.calledTicket.sequenceNumber} (${payload.calledTicket.studentName}) is nu aan de beurt.`
        : "Er wacht momenteel niemand in de queue.",
    );
  }

  async function finishCurrent(status: Extract<TicketStatus, "served" | "skipped" | "absent">) {
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch(`/api/queues/${queueId}/current`, {
      method: "POST",
      headers,
      body: JSON.stringify({ status, resolutionNote }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Huidig nummer afhandelen mislukt.");
      return;
    }

    setResolutionNote("");
    await fetchQueue();
    setStatusMessage(`Nummer ${payload.finishedTicket.sequenceNumber} gemarkeerd als ${status}.`);
  }

  async function updateBreak(action: "start" | "end") {
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch(`/api/queues/${queueId}/break`, {
      method: "POST",
      headers,
      body: JSON.stringify({ action }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Pauzestatus wijzigen mislukt.");
      return;
    }

    await fetchQueue();
    setStatusMessage(action === "start" ? "Pauze gestart." : "Pauze beeindigd.");
  }

  async function scheduleBreak() {
    const startsAtIso = new Date(breakStartsAt).toISOString();
    const headers = new Headers(authHeaders);
    headers.set("content-type", "application/json");

    const response = await fetch(`/api/queues/${queueId}/break`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "schedule",
        label: breakLabel,
        startsAt: startsAtIso,
        durationMinutes: breakDurationMinutes,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Pauze plannen mislukt.");
      return;
    }

    await fetchQueue();
    setStatusMessage(`Pauze "${breakLabel}" ingepland.`);
  }

  async function closeQueue() {
    const response = await fetch(`/api/queues/${queueId}/close`, {
      method: "POST",
      headers: authHeaders,
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue sluiten mislukt.");
      return;
    }

    await fetchQueue();
    setStatusMessage("Queue gesloten.");
  }

  useEffect(() => {
    if (!queueId.trim()) {
      return;
    }

    const eventSource = new EventSource(`/api/queues/${queueId}/stream`);
    const refresh = () => void fetchQueue();

    eventSource.addEventListener("QueueOpened", refresh);
    eventSource.addEventListener("QueueUpdated", refresh);
    eventSource.addEventListener("BreakScheduled", refresh);
    eventSource.addEventListener("QueuePaused", refresh);
    eventSource.addEventListener("QueueResumed", refresh);
    eventSource.addEventListener("QueueClosed", refresh);
    eventSource.addEventListener("TicketIssued", refresh);
    eventSource.addEventListener("TicketCalled", refresh);
    eventSource.addEventListener("TicketFinished", refresh);
    eventSource.addEventListener("TicketCancelled", refresh);

    return () => {
      eventSource.close();
    };
  }, [fetchQueue, queueId]);

  const waitingTickets = snapshot?.tickets.filter((ticket) => ticket.status === "waiting") ?? [];
  const historyTickets =
    snapshot?.tickets
      .filter((ticket) => ticket.status !== "waiting" && ticket.status !== "called")
      .slice()
      .reverse() ?? [];
  const currentNumber = snapshot?.currentTicket?.sequenceNumber ?? "-";
  const queueMode = snapshot?.queue.mode === "break" ? "Pauze" : "Actief";
  const unresolvedCount =
    (snapshot?.counts.skipped ?? 0) +
    (snapshot?.counts.absent ?? 0) +
    (snapshot?.counts.cancelled ?? 0);

  return (
    <main className="container">
      <section className="page-header">
        <div className="page-heading">
          <span className={`pill ${snapshot?.queue.status === "closed" ? "danger" : snapshot?.queue.status === "paused" ? "warn" : ""}`}>
            {snapshot ? `Queue ${snapshot.queue.status}` : "Docentconsole"}
          </span>
          <h1>Docentdashboard</h1>
          <p>
            Beheer je queue, roep studenten op en houd de flow overzichtelijk zonder tussen losse
            blokken te hoeven zoeken.
          </p>
        </div>
        <div className="page-actions">
          <Link href={`/student?queueId=${encodeURIComponent(queueId)}`} className="button secondary">
            Naar student
          </Link>
          <button className="button secondary" onClick={() => void fetchQueue(true)}>
            Vernieuwen
          </button>
        </div>
      </section>

      <section className="grid four">
        <article className="metric">
          <span className="muted">Queue id</span>
          <strong>{snapshot?.queue.id ?? queueId}</strong>
        </article>
        <article className="metric">
          <span className="muted">Nu aan de beurt</span>
          <strong>{currentNumber}</strong>
        </article>
        <article className="metric">
          <span className="muted">Wachtenden</span>
          <strong>{snapshot?.counts.waiting ?? 0}</strong>
        </article>
        <article className="metric">
          <span className="muted">Status</span>
          <strong>{queueMode}</strong>
        </article>
      </section>

      <section className="dashboard-shell">
        <div className="content-stack">
          <div className="card">
            <div className="section-head">
              <h2>Command center</h2>
              <span className="muted">Actueel nummer, acties en kernsignalen</span>
            </div>
            {snapshot?.currentTicket ? (
              <div className="stack">
                <div className="ticket-spotlight">
                  <div>
                    <div className="eyebrow">NU AAN DE BEURT</div>
                    <h3>#{snapshot.currentTicket.sequenceNumber} · {snapshot.currentTicket.studentName}</h3>
                    <p className="muted">{snapshot.currentTicket.topic}</p>
                  </div>
                  <span className="pill warn">Actief</span>
                </div>
                <div className="detail-grid">
                  <div className="subtle-box">
                    <strong>Student id</strong>
                    <span>{snapshot.currentTicket.studentId}</span>
                  </div>
                  <div className="subtle-box">
                    <strong>Onderwerp</strong>
                    <span>{snapshot.currentTicket.topic}</span>
                  </div>
                </div>
                <div className="subtle-box">
                    <strong>Notitie van student</strong>
                    <span>{snapshot.currentTicket.note || "Geen notitie meegegeven."}</span>
                  </div>
                <div className="micro-metrics">
                  <div className="subtle-box">
                    <strong>Wachtenden</strong>
                    <span>{snapshot?.counts.waiting ?? 0}</span>
                  </div>
                  <div className="subtle-box">
                    <strong>Geholpen</strong>
                    <span>{snapshot?.counts.served ?? 0}</span>
                  </div>
                  <div className="subtle-box">
                    <strong>Uitval</strong>
                    <span>{unresolvedCount}</span>
                  </div>
                </div>
                <label>
                  Resolution note
                  <textarea
                    value={resolutionNote}
                    onChange={(event) => setResolutionNote(event.target.value)}
                    placeholder="Kort resultaat of vervolgactie"
                  />
                </label>
                <div className="row">
                  <button className="button" onClick={() => finishCurrent("served")}>
                    Geholpen
                  </button>
                  <button className="button secondary" onClick={() => finishCurrent("skipped")}>
                    Overgeslagen
                  </button>
                  <button className="button danger" onClick={() => finishCurrent("absent")}>
                    Afwezig
                  </button>
                </div>
              </div>
            ) : (
              <div className="stack">
                <div className="empty">Er is nog niemand actief opgeroepen.</div>
                <div className="micro-metrics">
                  <div className="subtle-box">
                    <strong>Wachtenden</strong>
                    <span>{snapshot?.counts.waiting ?? 0}</span>
                  </div>
                  <div className="subtle-box">
                    <strong>Geholpen</strong>
                    <span>{snapshot?.counts.served ?? 0}</span>
                  </div>
                  <div className="subtle-box">
                    <strong>Uitval</strong>
                    <span>{unresolvedCount}</span>
                  </div>
                </div>
                <button className="button" onClick={callNext}>
                  Volgend nummer oproepen
                </button>
              </div>
            )}
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Wachtrij</h2>
              <span className="muted">Studenten die nog wachten</span>
            </div>
            {waitingTickets.length > 0 ? (
              <div className="queue-list">
                {waitingTickets.map((ticket) => (
                  <div key={ticket.id} className="queue-item detailed">
                    <div>
                      <strong>#{ticket.sequenceNumber} · {ticket.studentName}</strong>
                      <div className="muted">{ticket.topic}</div>
                      <div className="hint">{ticket.note || "Geen extra notitie."}</div>
                    </div>
                    <span className="pill warn">Wacht</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">De wachtrij is leeg.</div>
            )}
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Geschiedenis</h2>
              <span className="muted">Recent afgehandelde tickets</span>
            </div>
            {historyTickets.length > 0 ? (
              <div className="queue-list">
                {historyTickets.map((ticket) => (
                  <div key={ticket.id} className="queue-item detailed">
                    <div>
                      <strong>#{ticket.sequenceNumber} · {ticket.studentName}</strong>
                      <div className="muted">{ticket.topic}</div>
                      <div className="hint">{ticket.resolutionNote || "Geen notitie achtergelaten."}</div>
                    </div>
                    <span className={`pill ${statusClass(ticket.status)}`}>{ticket.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">Er is nog geen ticketgeschiedenis.</div>
            )}
          </div>
        </div>

        <div className="aside-stack">
          <div className="card">
            <div className="section-head">
              <h2>Queue setup</h2>
              {canToggleSetup ? (
                <div className="section-head-actions">
                  <span className="muted">Basisgegevens en acties</span>
                  <button
                    type="button"
                    className="button secondary compact-toggle"
                    onClick={() => setIsSetupCollapsed((current) => !current)}
                  >
                    {isSetupCollapsed ? "Uitklappen" : "Inklappen"}
                  </button>
                </div>
              ) : (
                <span className="muted">Basisgegevens en acties</span>
              )}
            </div>
            {isSetupCollapsed ? (
              <div className="compact-summary">
                <div className="subtle-box">
                  <strong>{snapshot?.queue.title ?? title}</strong>
                  <span>{snapshot?.queue.teacherName ?? teacherName} · {snapshot?.queue.location ?? location}</span>
                </div>
                <div className="row">
                  <button className="button secondary" onClick={() => void fetchQueue(true)}>
                    Vernieuwen
                  </button>
                  <button className="button danger" onClick={closeQueue}>
                    Sluiten
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="form-grid">
                  <label>
                    Teacher token
                    <input value={teacherToken} onChange={(event) => setTeacherToken(event.target.value)} />
                  </label>
                  <label>
                    Queue id
                    <input value={queueId} onChange={(event) => setQueueId(event.target.value)} />
                  </label>
                  <label>
                    Titel
                    <input value={title} onChange={(event) => setTitle(event.target.value)} />
                  </label>
                  <label>
                    Docentnaam
                    <input value={teacherName} onChange={(event) => setTeacherName(event.target.value)} />
                  </label>
                  <label>
                    Locatie
                    <input value={location} onChange={(event) => setLocation(event.target.value)} />
                  </label>
                  <label className="full">
                    Aankondiging
                    <textarea value={announcement} onChange={(event) => setAnnouncement(event.target.value)} />
                  </label>
                </div>
                <div className="row">
                  <button className="button" onClick={openQueue}>
                    Openen
                  </button>
                  <button className="button secondary" onClick={saveQueueDetails}>
                    Opslaan
                  </button>
                  <button className="button secondary" onClick={() => void fetchQueue(true)}>
                    Laden
                  </button>
                  <button className="button danger" onClick={closeQueue}>
                    Sluiten
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Queue informatie</h2>
              <span className="muted">Preview en basiscontext</span>
            </div>
            <div className="subtle-box">
              <strong>{snapshot?.queue.title ?? title}</strong>
              <span>{snapshot?.queue.teacherName ?? teacherName} · {snapshot?.queue.location ?? location}</span>
            </div>
            <div className="subtle-box">
              <strong>Aankondiging</strong>
              <span>{(snapshot?.queue.announcement ?? announcement) || "Geen aankondiging ingesteld."}</span>
            </div>
            <div className="subtle-box">
              <strong>Context</strong>
              <span>{snapshot?.queue.context ?? context}</span>
            </div>
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Pauzes</h2>
              <span className="muted">Planning en breakstatus</span>
            </div>
            <div className="form-grid">
              <label>
                Pauzenaam
                <input value={breakLabel} onChange={(event) => setBreakLabel(event.target.value)} />
              </label>
              <label>
                Starttijd
                <input type="datetime-local" value={breakStartsAt} onChange={(event) => setBreakStartsAt(event.target.value)} />
              </label>
              <label className="full">
                Duur in minuten
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={breakDurationMinutes}
                  onChange={(event) => setBreakDurationMinutes(Number(event.target.value))}
                />
              </label>
            </div>
            <div className="subtle-box">
              <strong>Volgende break</strong>
              <span>{snapshot?.nextBreak ? `${snapshot.nextBreak.label} · ${formatDateTime(snapshot.nextBreak.startsAt)}` : "Geen break gepland"}</span>
            </div>
            <div className="row">
              <button className="button secondary" onClick={scheduleBreak}>
                Pauze plannen
              </button>
                <button className="button" onClick={() => updateBreak("start")}>
                  Pauze starten
                </button>
              <button className="button secondary" onClick={() => updateBreak("end")}>
                Pauze stoppen
              </button>
              <Link href={`/student?queueId=${encodeURIComponent(queueId)}`} className="button secondary">
                Studentscherm
              </Link>
            </div>
            {snapshot?.queue.scheduledBreaks.length ? (
              <div className="queue-list">
                {snapshot.queue.scheduledBreaks.map((queueBreak) => (
                  <div key={queueBreak.id} className="queue-item">
                    <div>
                      <strong>{queueBreak.label}</strong>
                      <div className="muted">
                        {formatDateTime(queueBreak.startsAt)} tot {formatDateTime(queueBreak.endsAt)}
                      </div>
                    </div>
                    <span className={`pill ${queueBreak.status === "active" ? "warn" : queueBreak.status === "completed" ? "good" : ""}`}>
                      {queueBreak.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">Er staan nog geen breaks ingepland.</div>
            )}
          </div>
        </div>
      </section>

      {statusMessage ? <p className="hint">{statusMessage}</p> : null}
    </main>
  );
}
