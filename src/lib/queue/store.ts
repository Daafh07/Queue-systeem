import { queueEventBus } from "./events";
import type { Queue, QueueEvent, QueueEventType, ScheduledBreak, TeacherMode, Ticket, TicketStatus } from "./types";

interface QueueSnapshot {
  queue: Queue;
  tickets: Ticket[];
}

interface OpenQueueInput {
  queueId: string;
  title: string;
  context: string;
  teacherName: string;
  location: string;
  announcement: string;
  teacherId: string;
}

interface JoinQueueInput {
  studentId: string;
  studentName: string;
  topic: string;
  note: string;
}

interface UpdateQueueInput {
  title: string;
  context: string;
  teacherName: string;
  location: string;
  announcement: string;
}

class InMemoryQueueStore {
  private readonly queues = new Map<string, QueueSnapshot>();

  private cloneQueue(queue: Queue): Queue {
    return {
      ...queue,
      scheduledBreaks: queue.scheduledBreaks.map((queueBreak) => ({ ...queueBreak })),
    };
  }

  private cloneTicket(ticket: Ticket): Ticket {
    return { ...ticket };
  }

  openQueue(input: OpenQueueInput): Queue {
    if (this.queues.has(input.queueId)) {
      throw new Error("Queue already exists.");
    }

    const now = new Date().toISOString();
    const queue: Queue = {
      id: input.queueId,
      title: input.title,
      context: input.context,
      teacherName: input.teacherName,
      location: input.location,
      announcement: input.announcement,
      status: "open",
      teacherId: input.teacherId,
      mode: "active",
      currentTicketId: null,
      nextSequenceNumber: 1,
      scheduledBreaks: [],
      createdAt: now,
      updatedAt: now,
    };

    this.queues.set(input.queueId, { queue, tickets: [] });
    this.publish("QueueOpened", input.queueId, {
      title: input.title,
      context: input.context,
      teacherName: input.teacherName,
      location: input.location,
    });

    return this.cloneQueue(queue);
  }

  updateQueue(queueId: string, input: UpdateQueueInput): Queue {
    const snapshot = this.getQueueSnapshot(queueId);
    snapshot.queue.title = input.title;
    snapshot.queue.context = input.context;
    snapshot.queue.teacherName = input.teacherName;
    snapshot.queue.location = input.location;
    snapshot.queue.announcement = input.announcement;
    snapshot.queue.updatedAt = new Date().toISOString();

    this.publish("QueueUpdated", queueId, {
      title: input.title,
      teacherName: input.teacherName,
      location: input.location,
      announcement: input.announcement,
    });

    return this.cloneQueue(snapshot.queue);
  }

  closeQueue(queueId: string): Queue {
    const snapshot = this.getQueueSnapshot(queueId);
    snapshot.queue.status = "closed";
    snapshot.queue.mode = "active";
    snapshot.queue.currentTicketId = null;
    snapshot.queue.scheduledBreaks = snapshot.queue.scheduledBreaks.map((queueBreak) =>
      queueBreak.status === "active" ? { ...queueBreak, status: "completed" } : queueBreak,
    );
    snapshot.queue.updatedAt = new Date().toISOString();
    this.publish("QueueClosed", queueId, {});

    return this.cloneQueue(snapshot.queue);
  }

  scheduleBreak(queueId: string, label: string, startsAt: string, durationMinutes: number): Queue {
    const snapshot = this.getQueueSnapshot(queueId);

    if (snapshot.queue.status === "closed") {
      throw new Error("Queue is closed.");
    }

    const startDate = new Date(startsAt);
    if (Number.isNaN(startDate.getTime())) {
      throw new Error("Invalid break start time.");
    }

    const endsAt = new Date(startDate.getTime() + durationMinutes * 60_000).toISOString();
    const queueBreak: ScheduledBreak = {
      id: `${queueId}-break-${snapshot.queue.scheduledBreaks.length + 1}`,
      label,
      startsAt: startDate.toISOString(),
      endsAt,
      durationMinutes,
      status: "scheduled",
    };

    snapshot.queue.scheduledBreaks.push(queueBreak);
    snapshot.queue.scheduledBreaks.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
    snapshot.queue.updatedAt = new Date().toISOString();

    this.publish("BreakScheduled", queueId, {
      breakId: queueBreak.id,
      label,
      startsAt: queueBreak.startsAt,
      endsAt: queueBreak.endsAt,
      durationMinutes,
    });

    return this.cloneQueue(snapshot.queue);
  }

  setTeacherMode(queueId: string, mode: TeacherMode): Queue {
    const snapshot = this.getQueueSnapshot(queueId);

    if (snapshot.queue.status === "closed") {
      throw new Error("Queue is closed.");
    }

    const activeBreak = snapshot.queue.scheduledBreaks.find((queueBreak) => queueBreak.status === "active");

    if (mode === "break") {
      if (activeBreak) {
        throw new Error("Break is already active.");
      }

      const scheduledBreak =
        snapshot.queue.scheduledBreaks.find((queueBreak) => queueBreak.status === "scheduled") ?? null;
      const now = new Date();

      if (scheduledBreak) {
        scheduledBreak.status = "active";
        if (now.toISOString() < scheduledBreak.startsAt) {
          scheduledBreak.startsAt = now.toISOString();
          scheduledBreak.endsAt = new Date(now.getTime() + scheduledBreak.durationMinutes * 60_000).toISOString();
        }
      } else {
        snapshot.queue.scheduledBreaks.push({
          id: `${queueId}-break-${snapshot.queue.scheduledBreaks.length + 1}`,
          label: "Korte onderbreking",
          startsAt: now.toISOString(),
          endsAt: new Date(now.getTime() + 15 * 60_000).toISOString(),
          durationMinutes: 15,
          status: "active",
        });
      }
    } else if (activeBreak) {
      activeBreak.status = "completed";
      activeBreak.endsAt = new Date().toISOString();
    }

    snapshot.queue.mode = mode;
    snapshot.queue.status = mode === "break" ? "paused" : "open";
    snapshot.queue.updatedAt = new Date().toISOString();

    this.publish(mode === "break" ? "QueuePaused" : "QueueResumed", queueId, { mode });

    return this.cloneQueue(snapshot.queue);
  }

  joinQueue(queueId: string, input: JoinQueueInput): Ticket {
    const snapshot = this.getQueueSnapshot(queueId);

    if (snapshot.queue.status !== "open") {
      throw new Error("Queue is not open.");
    }

    const existingTicket = snapshot.tickets.find(
      (ticket) => ticket.studentId === input.studentId && (ticket.status === "waiting" || ticket.status === "called"),
    );

    if (existingTicket) {
      return this.cloneTicket(existingTicket);
    }

    const now = new Date().toISOString();
    const ticket: Ticket = {
      id: `${queueId}-${snapshot.queue.nextSequenceNumber}`,
      queueId,
      sequenceNumber: snapshot.queue.nextSequenceNumber,
      studentId: input.studentId,
      studentName: input.studentName,
      topic: input.topic,
      note: input.note,
      status: "waiting",
      createdAt: now,
      calledAt: null,
      finishedAt: null,
      resolutionNote: "",
      updatedAt: now,
    };

    snapshot.queue.nextSequenceNumber += 1;
    snapshot.queue.updatedAt = now;
    snapshot.tickets.push(ticket);
    this.publish("TicketIssued", queueId, {
      ticketId: ticket.id,
      sequenceNumber: ticket.sequenceNumber,
      studentName: ticket.studentName,
      topic: ticket.topic,
    });

    return this.cloneTicket(ticket);
  }

  leaveQueue(queueId: string, studentId: string): Ticket {
    const snapshot = this.getQueueSnapshot(queueId);
    const ticket = [...snapshot.tickets]
      .reverse()
      .find(
        (candidate) =>
          candidate.studentId === studentId && (candidate.status === "waiting" || candidate.status === "called"),
      );

    if (!ticket) {
      throw new Error("No active ticket found for this student.");
    }

    const now = new Date().toISOString();
    ticket.status = "cancelled";
    ticket.finishedAt = now;
    ticket.updatedAt = now;
    ticket.resolutionNote = "Student left the queue.";

    if (snapshot.queue.currentTicketId === ticket.id) {
      snapshot.queue.currentTicketId = null;
    }

    snapshot.queue.updatedAt = now;
    this.publish("TicketCancelled", queueId, {
      ticketId: ticket.id,
      sequenceNumber: ticket.sequenceNumber,
      studentName: ticket.studentName,
    });

    return this.cloneTicket(ticket);
  }

  getQueue(queueId: string): QueueSnapshot {
    const snapshot = this.getQueueSnapshot(queueId);

    return {
      queue: this.cloneQueue(snapshot.queue),
      tickets: snapshot.tickets.map((ticket) => this.cloneTicket(ticket)),
    };
  }

  getTicketForStudent(queueId: string, studentId: string): Ticket | null {
    const snapshot = this.getQueueSnapshot(queueId);
    const activeTicket =
      snapshot.tickets.find(
        (ticket) => ticket.studentId === studentId && (ticket.status === "waiting" || ticket.status === "called"),
      ) ?? null;

    if (activeTicket) {
      return this.cloneTicket(activeTicket);
    }

    const latestTicket = [...snapshot.tickets].reverse().find((ticket) => ticket.studentId === studentId);
    return latestTicket ? this.cloneTicket(latestTicket) : null;
  }

  finishCurrentTicket(
    queueId: string,
    finishedStatus: Extract<TicketStatus, "served" | "skipped" | "absent">,
    resolutionNote: string,
  ): {
    queue: Queue;
    finishedTicket: Ticket;
  } {
    const snapshot = this.getQueueSnapshot(queueId);

    if (snapshot.queue.status === "closed") {
      throw new Error("Queue is closed.");
    }

    const currentTicket = snapshot.queue.currentTicketId
      ? snapshot.tickets.find((ticket) => ticket.id === snapshot.queue.currentTicketId)
      : null;

    if (!currentTicket || currentTicket.status !== "called") {
      throw new Error("There is no active called ticket.");
    }

    const now = new Date().toISOString();
    currentTicket.status = finishedStatus;
    currentTicket.finishedAt = now;
    currentTicket.updatedAt = now;
    currentTicket.resolutionNote = resolutionNote;
    snapshot.queue.currentTicketId = null;
    snapshot.queue.updatedAt = now;

    this.publish("TicketFinished", queueId, {
      ticketId: currentTicket.id,
      sequenceNumber: currentTicket.sequenceNumber,
      finishedStatus,
      resolutionNote,
    });

    return {
      queue: this.cloneQueue(snapshot.queue),
      finishedTicket: this.cloneTicket(currentTicket),
    };
  }

  callNext(queueId: string): {
    calledTicket: Ticket | null;
    queue: Queue;
  } {
    const snapshot = this.getQueueSnapshot(queueId);

    if (snapshot.queue.status === "closed") {
      throw new Error("Queue is closed.");
    }

    if (snapshot.queue.mode === "break") {
      throw new Error("Teacher is on break.");
    }

    const currentTicket = snapshot.queue.currentTicketId
      ? snapshot.tickets.find((ticket) => ticket.id === snapshot.queue.currentTicketId)
      : null;

    if (currentTicket && currentTicket.status === "called") {
      throw new Error("Finish the current ticket before calling the next one.");
    }

    const now = new Date().toISOString();
    const nextTicket = snapshot.tickets.find((ticket) => ticket.status === "waiting") ?? null;

    if (nextTicket) {
      nextTicket.status = "called";
      nextTicket.calledAt = now;
      nextTicket.updatedAt = now;
      snapshot.queue.currentTicketId = nextTicket.id;
      snapshot.queue.updatedAt = now;
      this.publish("TicketCalled", queueId, {
        ticketId: nextTicket.id,
        sequenceNumber: nextTicket.sequenceNumber,
        studentName: nextTicket.studentName,
      });
    } else {
      snapshot.queue.currentTicketId = null;
      snapshot.queue.updatedAt = now;
    }

    return {
      calledTicket: nextTicket ? this.cloneTicket(nextTicket) : null,
      queue: this.cloneQueue(snapshot.queue),
    };
  }

  private publish(type: QueueEventType, queueId: string, payload: Record<string, unknown>): void {
    const event: QueueEvent = {
      type,
      queueId,
      timestamp: new Date().toISOString(),
      payload,
    };
    queueEventBus.publish(event);
  }

  private getQueueSnapshot(queueId: string): QueueSnapshot {
    const snapshot = this.queues.get(queueId);
    if (!snapshot) {
      throw new Error("Queue not found.");
    }

    return snapshot;
  }
}

declare global {
  var __inMemoryQueueStore: InMemoryQueueStore | undefined;
}

export const queueStore = globalThis.__inMemoryQueueStore ?? new InMemoryQueueStore();

if (!globalThis.__inMemoryQueueStore) {
  globalThis.__inMemoryQueueStore = queueStore;
}
