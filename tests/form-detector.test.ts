import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scanFormFields } from '../src/content/form-detector';

describe('form-detector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    // Mock bounding rect & offsetParent in JSDOM
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return this.style.display === 'none' ? null : document.body;
      },
    });
    HTMLElement.prototype.getBoundingClientRect = vi.fn(() => ({
      width: 200,
      height: 30,
      top: 0,
      left: 0,
      bottom: 30,
      right: 200,
      x: 0,
      y: 0,
      toJSON: () => {},
    }));
  });

  it('detects native inputs, ARIA radiogroups, and skips password/credit-card/hidden fields', () => {
    document.body.innerHTML = `
      <form>
        <label for="full_name">Full Name</label>
        <input id="full_name" name="full_name" type="text" required />

        <label for="pw">Password</label>
        <input id="pw" name="password" type="password" />

        <label for="cc">Card Number</label>
        <input id="cc" name="cc" autocomplete="cc-number" type="text" />

        <input type="hidden" name="csrf" value="abc" />

        <div role="radiogroup" aria-label="Degree Level">
          <div role="radio" aria-checked="false">B.S.</div>
          <div role="radio" aria-checked="true">M.S.</div>
        </div>
      </form>
    `;

    const fields = scanFormFields(document);
    expect(fields).toHaveLength(2);
    expect(fields[0].label).toBe('Full Name');
    expect(fields[0].required).toBe(true);
    expect(fields[1].tag).toBe('aria-radiogroup');
    expect(fields[1].options).toEqual(['B.S.', 'M.S.']);
    expect(fields[1].currentValue).toBe('M.S.');
  });

  it('traverses open Shadow DOM roots', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <label for="shadow_email">Work Email</label>
      <input id="shadow_email" type="email" />
    `;

    const fields = scanFormFields(document);
    expect(fields).toHaveLength(1);
    expect(fields[0].type).toBe('email');
    expect(fields[0].id).toBe('shadow_email');
  });
});
