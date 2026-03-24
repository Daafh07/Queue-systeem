"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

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
  sequenceNumber: number;
  studentName: string;
  topic: string;
  note: string;
  status: TicketStatus;
  resolutionNote: string;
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
    scheduledBreaks: ScheduledBreak[];
  };
  currentTicket: TicketView | null;
  nextBreak: ScheduledBreak | null;
  averageServiceMinutes: number;
  counts: {
    waiting: number;
  };
  tickets: Array<TicketView & { studentId: string }>;
  myTicket: (TicketView & { studentId: string }) | null;
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("nl-NL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function ticketStatusText(ticket: TicketView | null, waitingAhead: number): string {
  if (!ticket) return "Schrijf je in om een nummer te krijgen.";
  if (ticket.status === "waiting") return `Er staan nog ${waitingAhead} student(en) voor je.`;
  if (ticket.status === "called") return "Jij bent nu aan de beurt.";
  if (ticket.status === "served") return "Je ticket is behandeld.";
  if (ticket.status === "skipped") return "Je ticket is overgeslagen.";
  if (ticket.status === "absent") return "Je ticket is gemarkeerd als afwezig.";
  return "Je hebt de queue verlaten.";
}

export default function StudentPage() {
  const router = useRouter();
  const pathname = usePathname();
  const [queueId, setQueueId] = useState(() => {
    if (typeof window === "undefined") {
      return "ict-helpdesk";
    }

    return new URLSearchParams(window.location.search).get("queueId") ?? "ict-helpdesk";
  });
  const [studentId, setStudentId] = useState("student-001");
  const [studentName, setStudentName] = useState("Sam Student");
  const [topic, setTopic] = useState("Feedback op mijn databasequery");
  const [note, setNote] = useState("Ik loop vast op joins en indexing.");
  const [snapshot, setSnapshot] = useState<QueueSnapshotResponse | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [eventMessage, setEventMessage] = useState("");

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

  const fetchSnapshot = useCallback(async (showMessage = false) => {
    const response = await fetch(`/api/queues/${queueId}?studentId=${encodeURIComponent(studentId)}`);
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue ophalen mislukt.");
      return;
    }

    setSnapshot(payload);
    if (showMessage) {
      setStatusMessage("Queue bijgewerkt.");
    }
  }, [queueId, studentId]);

  async function joinQueue() {
    const response = await fetch(`/api/queues/${queueId}/join`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ studentId, studentName, topic, note }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Inschrijven mislukt.");
      return;
    }

    await fetchSnapshot();
    setStatusMessage(`Je bent ingeschreven met nummer ${payload.ticket.sequenceNumber}.`);
  }

  async function leaveQueue() {
    const response = await fetch(`/api/queues/${queueId}/leave`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ studentId }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setStatusMessage(payload.error ?? "Queue verlaten mislukt.");
      return;
    }

    await fetchSnapshot();
    setStatusMessage(`Nummer ${payload.ticket.sequenceNumber} is uit de queue gehaald.`);
  }

  useEffect(() => {
    if (!queueId.trim()) {
      return;
    }

    const eventSource = new EventSource(`/api/queues/${queueId}/stream`);
    const refresh = () => void fetchSnapshot();

    eventSource.addEventListener("QueueUpdated", refresh);
    eventSource.addEventListener("TicketIssued", refresh);
    eventSource.addEventListener("TicketCalled", (event) => {
      const parsed = JSON.parse((event as MessageEvent).data) as {
        payload: { sequenceNumber: number; studentName?: string };
      };
      setEventMessage(
        parsed.payload.studentName
          ? `${parsed.payload.studentName} met nummer ${parsed.payload.sequenceNumber} wordt nu geholpen.`
          : `Nummer ${parsed.payload.sequenceNumber} wordt nu geholpen.`,
      );
      refresh();
    });
    eventSource.addEventListener("TicketFinished", refresh);
    eventSource.addEventListener("TicketCancelled", refresh);
    eventSource.addEventListener("BreakScheduled", refresh);
    eventSource.addEventListener("QueuePaused", () => {
      setEventMessage("De docent is met pauze.");
      refresh();
    });
    eventSource.addEventListener("QueueResumed", () => {
      setEventMessage("De docent is terug van pauze.");
      refresh();
    });
    eventSource.addEventListener("QueueClosed", () => {
      setEventMessage("De queue is gesloten.");
      refresh();
    });

    return () => {
      eventSource.close();
    };
  }, [fetchSnapshot, queueId]);

  const myWaitingTicket =
    snapshot?.tickets.find(
      (ticket) => ticket.studentId === studentId && (ticket.status === "waiting" || ticket.status === "called"),
    ) ?? null;
  const waitingAhead = myWaitingTicket
    ? snapshot?.tickets.filter(
        (ticket) => ticket.status === "waiting" && ticket.sequenceNumber < myWaitingTicket.sequenceNumber,
      ).length ?? 0
    : 0;
  const estimatedWait = myWaitingTicket ? waitingAhead * (snapshot?.averageServiceMinutes ?? 6) : 0;

  return (
    <main className="container">
      <section className="page-header">
        <div className="page-heading">
          <span className={`pill ${snapshot?.queue.status === "paused" ? "warn" : snapshot?.queue.status === "closed" ? "danger" : ""}`}>
            {snapshot ? snapshot.queue.title : "Studentenportaal"}
          </span>
          <h1>Studentenportaal</h1>
          <p>
            Schrijf je in, volg je ticket en zie in één oogopslag hoe lang het ongeveer duurt
            voordat jij aan de beurt bent.
          </p>
        </div>
        <div className="page-actions">
          <Link href={`/teacher?queueId=${encodeURIComponent(queueId)}`} className="button secondary">
            Naar docent
          </Link>
          <button className="button secondary" onClick={() => void fetchSnapshot(true)}>
            Vernieuwen
          </button>
        </div>
      </section>

      <section className="grid four">
        <article className="metric">
          <span className="muted">Queue</span>
          <strong>{snapshot?.queue.id ?? queueId}</strong>
        </article>
        <article className="metric">
          <span className="muted">Nu aan de beurt</span>
          <strong>{snapshot?.currentTicket?.sequenceNumber ?? "-"}</strong>
        </article>
        <article className="metric">
          <span className="muted">Voor jou</span>
          <strong>{waitingAhead}</strong>
        </article>
        <article className="metric">
          <span className="muted">Schatting</span>
          <strong>{estimatedWait} min</strong>
        </article>
      </section>

      <section className="dashboard-shell">
        <div className="content-stack">
          <div className="card">
            <div className="section-head">
              <h2>Inschrijven</h2>
              <span className="muted">Geef docent direct context</span>
            </div>
            <div className="form-grid">
              <label>
                Queue id
                <input value={queueId} onChange={(event) => setQueueId(event.target.value)} />
              </label>
              <label>
                Student id
                <input value={studentId} onChange={(event) => setStudentId(event.target.value)} />
              </label>
              <label>
                Naam
                <input value={studentName} onChange={(event) => setStudentName(event.target.value)} />
              </label>
              <label>
                Onderwerp
                <input value={topic} onChange={(event) => setTopic(event.target.value)} />
              </label>
              <label className="full">
                Notitie
                <textarea value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
            </div>
            <div className="row">
              <button className="button" onClick={joinQueue}>
                Inschrijven
              </button>
              <button className="button secondary" onClick={() => void fetchSnapshot(true)}>
                Verversen
              </button>
              <button className="button danger" onClick={leaveQueue}>
                Queue verlaten
              </button>
            </div>
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Mijn ticket</h2>
              <span className="muted">Live voortgang van jouw aanvraag</span>
            </div>
            {snapshot?.myTicket ? (
              <div className="stack">
                <div className="ticket-spotlight">
                  <div>
                    <div className="eyebrow">TICKET</div>
                    <h3>#{snapshot.myTicket.sequenceNumber} · {snapshot.myTicket.studentName}</h3>
                    <p className="muted">{snapshot.myTicket.topic}</p>
                  </div>
                  <span className={`pill ${snapshot.myTicket.status === "served" ? "good" : snapshot.myTicket.status === "waiting" || snapshot.myTicket.status === "called" ? "warn" : "danger"}`}>
                    {snapshot.myTicket.status}
                  </span>
                </div>
                <div className="subtle-box">
                  <strong>Jouw notitie</strong>
                  <span>{snapshot.myTicket.note || "Geen extra notitie."}</span>
                </div>
                <div className="subtle-box">
                  <strong>Status</strong>
                  <span>{ticketStatusText(snapshot.myTicket, waitingAhead)}</span>
                </div>
                {snapshot.myTicket.resolutionNote ? (
                  <div className="subtle-box">
                    <strong>Notitie van docent</strong>
                    <span>{snapshot.myTicket.resolutionNote}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="empty">Je hebt nog geen actief ticket.</div>
            )}
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Live queue</h2>
              <span className="muted">Studenten die nog wachten</span>
            </div>
            {snapshot?.tickets.filter((ticket) => ticket.status === "waiting").length ? (
              <div className="queue-list">
                {snapshot?.tickets
                  .filter((ticket) => ticket.status === "waiting")
                  .map((ticket) => (
                    <div key={ticket.id} className="queue-item">
                      <div>
                        <strong>#{ticket.sequenceNumber} · {ticket.studentName}</strong>
                        <div className="muted">{ticket.topic}</div>
                      </div>
                      <span className="pill warn">Wacht</span>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="empty">Er wachten momenteel geen studenten.</div>
            )}
          </div>
        </div>

        <div className="aside-stack">
          <div className="card">
            <div className="section-head">
              <h2>Queue informatie</h2>
              <span className="muted">Waar en hoe het spreekuur loopt</span>
            </div>
            <div className="subtle-box">
              <strong>{snapshot?.queue.teacherName ?? "Docent"}</strong>
              <span>{snapshot?.queue.location ?? "Locatie volgt"}</span>
            </div>
            <div className="subtle-box">
              <strong>Aankondiging</strong>
              <span>{snapshot?.queue.announcement ?? "Nog geen aankondiging ingesteld."}</span>
            </div>
            <div className="subtle-box">
              <strong>Context</strong>
              <span>{snapshot?.queue.context ?? "Laad eerst een queue."}</span>
            </div>
            {snapshot?.nextBreak ? (
              <div className="subtle-box">
                <strong>Volgende break</strong>
                <span>{snapshot.nextBreak.label} · {formatDateTime(snapshot.nextBreak.startsAt)}</span>
              </div>
            ) : null}
          </div>

          <div className="card">
            <div className="section-head">
              <h2>Wachtinfo</h2>
              <span className="muted">Realistische indicatie</span>
            </div>
            <div className="subtle-box">
              <strong>Wachtenden totaal</strong>
              <span>{snapshot?.counts.waiting ?? 0}</span>
            </div>
            <div className="subtle-box">
              <strong>Gemiddelde behandeltijd</strong>
              <span>{snapshot?.averageServiceMinutes ?? 0} minuten</span>
            </div>
            <div className="subtle-box">
              <strong>Jouw positie</strong>
              <span>{myWaitingTicket ? `${waitingAhead} student(en) voor je` : "Nog geen actieve positie"}</span>
            </div>
          </div>
        </div>
      </section>

      {eventMessage ? <p className="hint">{eventMessage}</p> : null}
      {statusMessage ? <p className="hint">{statusMessage}</p> : null}
    </main>
  );
}
