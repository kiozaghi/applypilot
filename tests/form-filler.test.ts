import { beforeEach, describe, expect, it } from 'vitest';
import { applyFillInstructions, undoFillSnapshot } from '../src/content/form-filler';

describe('form-filler', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('sets input and textarea values using prototype setters and restores on undo', async () => {
    document.body.innerHTML = `
      <input id="name" data-ap-idx="0" value="Old Name" />
      <textarea id="bio" data-ap-idx="1">Old Bio</textarea>
    `;

    const inputEl = document.getElementById('name') as HTMLInputElement;
    const textEl = document.getElementById('bio') as HTMLTextAreaElement;

    const result = await applyFillInstructions(
      [
        { index: 0, value: 'Jane Doe', confidence: 'high', source: 'local' },
        { index: 1, value: 'Senior Engineer', confidence: 'medium', source: 'gemini' },
      ],
      0,
      {
        0: { label: 'Name', name: 'name' },
        1: { label: 'Bio', name: 'bio' },
      }
    );

    expect(result.filledCount).toBe(2);
    expect(inputEl.value).toBe('Jane Doe');
    expect(textEl.value).toBe('Senior Engineer');
    expect(inputEl.classList.contains('applypilot-filled-high')).toBe(true);
    expect(textEl.classList.contains('applypilot-filled-review')).toBe(true);

    const reverted = undoFillSnapshot(result.undoSnapshot);
    expect(reverted).toBe(2);
    expect(inputEl.value).toBe('Old Name');
    expect(textEl.value).toBe('Old Bio');
    expect(inputEl.classList.contains('applypilot-filled-high')).toBe(false);
  });
});
