import { z } from "zod";

export const queueIdSchema = z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_-]+$/);
export const studentIdSchema = z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9_-]+$/);

export const openQueueSchema = z.object({
  queueId: queueIdSchema,
  title: z.string().trim().min(3).max(80),
  context: z.string().trim().min(3).max(120),
  teacherName: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(80),
  announcement: z.string().trim().max(240).default(""),
});

export const joinQueueSchema = z.object({
  studentId: studentIdSchema,
  studentName: z.string().trim().min(2).max(60),
  topic: z.string().trim().min(2).max(80),
  note: z.string().trim().max(200).default(""),
});

export const updateQueueSchema = z.object({
  title: z.string().trim().min(3).max(80),
  context: z.string().trim().min(3).max(120),
  teacherName: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(80),
  announcement: z.string().trim().max(240).default(""),
});

export const callNextSchema = z.object({});

export const finishTicketSchema = z.object({
  status: z.enum(["served", "skipped", "absent"]),
  resolutionNote: z.string().trim().max(240).default(""),
});

export const leaveQueueSchema = z.object({
  studentId: studentIdSchema,
});

export const breakSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
  }),
  z.object({
    action: z.literal("end"),
  }),
  z.object({
    action: z.literal("schedule"),
    label: z.string().trim().min(2).max(60),
    startsAt: z.string().datetime(),
    durationMinutes: z.number().int().min(1).max(180),
  }),
]);
