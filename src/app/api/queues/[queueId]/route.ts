import { NextRequest, NextResponse } from "next/server";
import { queueIdSchema, studentIdSchema, updateQueueSchema } from "@/lib/queue/schemas";
import { assertTeacherAccess } from "@/lib/queue/security";
import { queueStore } from "@/lib/queue/store";

interface RouteContext {
  params: Promise<{ queueId: string }>;
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const params = await context.params;
  const queueIdResult = queueIdSchema.safeParse(params.queueId);

  if (!queueIdResult.success) {
    return NextResponse.json({ error: "Invalid queue id." }, { status: 400 });
  }

  const studentIdParam = request.nextUrl.searchParams.get("studentId");
  const studentIdResult = studentIdParam ? studentIdSchema.safeParse(studentIdParam) : null;

  if (studentIdResult && !studentIdResult.success) {
    return NextResponse.json({ error: "Invalid student id." }, { status: 400 });
  }

  try {
    const snapshot = queueStore.getQueue(queueIdResult.data);
    const currentTicket = snapshot.tickets.find((ticket) => ticket.status === "called") ?? null;
    const waitingCount = snapshot.tickets.filter((ticket) => ticket.status === "waiting").length;
    const servedCount = snapshot.tickets.filter((ticket) => ticket.status === "served").length;
    const skippedCount = snapshot.tickets.filter((ticket) => ticket.status === "skipped").length;
    const absentCount = snapshot.tickets.filter((ticket) => ticket.status === "absent").length;
    const cancelledCount = snapshot.tickets.filter((ticket) => ticket.status === "cancelled").length;
    const myTicket = studentIdResult?.success
      ? queueStore.getTicketForStudent(queueIdResult.data, studentIdResult.data)
      : null;
    const completedTickets = snapshot.tickets.filter(
      (ticket) => ticket.status === "served" && ticket.calledAt && ticket.finishedAt,
    );
    const averageServiceMinutes = completedTickets.length
      ? Math.round(
          completedTickets.reduce((total, ticket) => {
            const calledAt = new Date(ticket.calledAt ?? ticket.createdAt).getTime();
            const finishedAt = new Date(ticket.finishedAt ?? ticket.updatedAt).getTime();
            return total + Math.max(1, (finishedAt - calledAt) / 60_000);
          }, 0) / completedTickets.length,
        )
      : 6;
    const nextBreak =
      snapshot.queue.scheduledBreaks.find((queueBreak) => queueBreak.status === "active") ??
      snapshot.queue.scheduledBreaks.find((queueBreak) => queueBreak.status === "scheduled") ??
      null;
    const shareUrl = `/student?queueId=${encodeURIComponent(snapshot.queue.id)}`;

    return NextResponse.json({
      queue: snapshot.queue,
      tickets: snapshot.tickets,
      currentTicket,
      waitingCount,
      nextBreak,
      averageServiceMinutes,
      shareUrl,
      counts: {
        total: snapshot.tickets.length,
        waiting: waitingCount,
        served: servedCount,
        skipped: skippedCount,
        absent: absentCount,
        cancelled: cancelledCount,
      },
      myTicket,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to read queue." },
      { status: 404 },
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const auth = assertTeacherAccess(request);

  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }

  const params = await context.params;
  const queueIdResult = queueIdSchema.safeParse(params.queueId);

  if (!queueIdResult.success) {
    return NextResponse.json({ error: "Invalid queue id." }, { status: 400 });
  }

  const payload = await request.json().catch(() => null);
  const parsedBody = updateQueueSchema.safeParse(payload);

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid payload.", issues: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const queue = queueStore.updateQueue(queueIdResult.data, parsedBody.data);
    return NextResponse.json({ queue });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update queue." },
      { status: 409 },
    );
  }
}
