import { z } from 'zod';
import { recentQuestions, visibleAnswer } from './review';

// Send only source, questions and host-rendered values. Runtime checkpoints
// and private guest state stay in this tab.
export const followUpRequest = z
  .strictObject({
    prompt: z.string().trim().min(1).max(800),
    followUps: recentQuestions,
    question: z.string().trim().min(1).max(800),
    visible: visibleAnswer,
    source: z.string().min(1).max(16384),
  })
  .refine((value) => JSON.stringify(value).length <= 48000);
export type FollowUpRequest = z.infer<typeof followUpRequest>;
