import { beforeEach, describe, expect, it, vi } from 'vitest';

const memoryStore: Record<string, unknown> = {};

// Mock chrome.storage.local before importing application-service
vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: memoryStore[key] })),
      set: vi.fn(async (obj: Record<string, unknown>) => {
        Object.assign(memoryStore, obj);
      }),
      remove: vi.fn(async (key: string) => {
        delete memoryStore[key];
      }),
    },
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
});

import {
  exportApplicationsCsv,
  normalizeOriginPath,
  upsertApplicationFromFill,
} from '../src/lib/application-service';

describe('application-service', () => {
  beforeEach(() => {
    for (const k of Object.keys(memoryStore)) delete memoryStore[k];
  });

  it('merges multi-step form fills on the same origin+path into one ApplicationRecord', async () => {
    const step1 = await upsertApplicationFromFill({
      kbId: 'kb_1',
      kbName: 'Personal',
      url: 'https://jobs.example.com/apply/123/?step=1',
      pageTitle: 'Software Engineer — Step 1',
      filledAnswers: [
        {
          fieldIndex: 0,
          fieldLabel: 'Full Name',
          value: 'Jane Doe',
          confidence: 'high',
          source: 'local',
        },
      ],
    });

    const step2 = await upsertApplicationFromFill({
      kbId: 'kb_1',
      kbName: 'Personal',
      url: 'https://jobs.example.com/apply/123/?step=2',
      pageTitle: 'Software Engineer — Step 2',
      filledAnswers: [
        {
          fieldIndex: 1,
          fieldLabel: 'Why us?',
          value: 'Great mission',
          confidence: 'high',
          source: 'gemini',
        },
      ],
    });

    expect(step2.id).toBe(step1.id);
    expect(step2.filledAnswers).toHaveLength(2);
    expect(normalizeOriginPath('https://jobs.example.com/apply/123/?step=2')).toBe(
      'https://jobs.example.com/apply/123'
    );
  });

  it('escapes CSV cells properly', async () => {
    const rec = await upsertApplicationFromFill({
      kbId: 'kb_1',
      kbName: 'Startup, "Seed"',
      url: 'https://grants.example.com/apply',
      pageTitle: 'Grant "2026"',
      filledAnswers: [],
    });

    const csv = exportApplicationsCsv([rec]);
    expect(csv).toContain('"Grant ""2026"""');
    expect(csv).toContain('"Startup, ""Seed"""');
  });
});
