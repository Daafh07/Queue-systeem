export type QueueStatus = "open" | "paused" | "closed";
export type TeacherMode = "active" | "break";
export type TicketStatus = "waiting" | "called" | "served" | "skipped" | "absent" | "cancelled";

export interface ScheduledBreak {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: "scheduled" | "active" | "completed";
}

export interface Queue {
  id: string;
  title: string;
  context: string;
  teacherName: string;
  location: string;
  announcement: string;
  status: QueueStatus;
  teacherId: string;
  mode: TeacherMode;
  currentTicketId: string | null;
  nextSequenceNumber: number;
  scheduledBreaks: ScheduledBreak[];
  createdAt: string;
  updatedAt: string;
}

export interface Ticket {
  id: string;
  queueId: string;
  sequenceNumber: number;
  studentId: string;
  studentName: string;
  topic: string;
  note: string;
  status: TicketStatus;
  createdAt: string;
  calledAt: string | null;
  finishedAt: string | null;
  resolutionNote: string;
  updatedAt: string;
}

export type QueueEventType =
  | "QueueOpened"
  | "QueueUpdated"
  | "BreakScheduled"
  | "QueuePaused"
  | "QueueResumed"
  | "QueueClosed"
  | "TicketIssued"
  | "TicketCalled"
  | "TicketFinished"
  | "TicketCancelled";

export interface QueueEvent {
  type: QueueEventType;
  queueId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}
