import type { FillFrameResultPayload, FillInstruction } from '../types/messages';
import type { FilledAnswer, UndoSnapshotItem } from '../types/models';

const HIGHLIGHT_CLASS_HIGH = 'applypilot-filled-high';
const HIGHLIGHT_CLASS_REVIEW = 'applypilot-filled-review';

function findElementsByIndex(index: number, root: Document | ShadowRoot = document): HTMLElement[] {
  const found: HTMLElement[] = [];
  const direct = root.querySelectorAll(`[data-ap-idx="${index}"]`);
  direct.forEach((el) => {
    if (el instanceof HTMLElement) found.push(el);
  });

  const all = root.querySelectorAll('*');
  for (const node of all) {
    if (node instanceof HTMLElement && node.shadowRoot) {
      found.push(...findElementsByIndex(index, node.shadowRoot));
    }
  }
  return found;
}

export function setFrameworkSafeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true, composed: true }));
}

function setFrameworkSafeChecked(el: HTMLInputElement, checked: boolean): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'checked')?.set;
  if (setter) {
    setter.call(el, checked);
  } else {
    el.checked = checked;
  }
  el.dispatchEvent(new Event('click', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

function applyConfidenceHighlight(el: HTMLElement, confidence: string): void {
  el.classList.remove(HIGHLIGHT_CLASS_HIGH, HIGHLIGHT_CLASS_REVIEW);
  if (confidence === 'high') {
    el.classList.add(HIGHLIGHT_CLASS_HIGH);
    el.style.outline = '2px solid #22c55e';
    el.style.outlineOffset = '1px';
  } else {
    el.classList.add(HIGHLIGHT_CLASS_REVIEW);
    el.style.outline = '2px solid #f59e0b';
    el.style.outlineOffset = '1px';
  }
}

function clearHighlight(el: HTMLElement): void {
  el.classList.remove(HIGHLIGHT_CLASS_HIGH, HIGHLIGHT_CLASS_REVIEW);
  el.style.outline = '';
  el.style.outlineOffset = '';
}

async function fillAriaListbox(trigger: HTMLElement, targetValue: string): Promise<boolean> {
  const normalized = targetValue.trim().toLowerCase();
  trigger.click();
  await new Promise((r) => setTimeout(r, 150));

  const options = Array.from(document.querySelectorAll('[role="option"]')) as HTMLElement[];
  const match =
    options.find((o) => o.textContent?.trim().toLowerCase() === normalized) ||
    options.find((o) => o.textContent?.trim().toLowerCase().includes(normalized));

  if (match) {
    match.click();
    return true;
  }
  return false;
}

export async function applyFillInstructions(
  instructions: FillInstruction[],
  frameId = 0,
  fieldLabels: Record<number, { label: string; name: string }> = {}
): Promise<FillFrameResultPayload> {
  let filledCount = 0;
  let skippedCount = 0;
  const undoSnapshot: UndoSnapshotItem[] = [];
  const filledAnswers: FilledAnswer[] = [];

  for (const instr of instructions) {
    if (instr.value === undefined || instr.value === null || instr.value === '') {
      skippedCount++;
      continue;
    }

    const elements = findElementsByIndex(instr.index);
    if (elements.length === 0) {
      skippedCount++;
      continue;
    }

    const primaryEl = elements[0];
    const tag = primaryEl.tagName.toLowerCase();
    const role = (primaryEl.getAttribute('role') || '').toLowerCase();
    const type = (primaryEl.getAttribute('type') || (primaryEl as HTMLInputElement).type || '').toLowerCase();

    try {
      if (tag === 'input' && type === 'radio') {
        const radios = elements as HTMLInputElement[];
        const targetLower = instr.value.trim().toLowerCase();
        const prevChecked = radios.find((r) => r.checked)?.value || '';
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag,
          type,
          previousValue: prevChecked,
        });

        const matchedRadio = radios.find((r) => {
          const rLabel =
            (r.closest('label')?.textContent || r.getAttribute('aria-label') || r.value || '')
              .trim()
              .toLowerCase();
          return r.value.toLowerCase() === targetLower || rLabel === targetLower || rLabel.includes(targetLower);
        });

        if (matchedRadio) {
          setFrameworkSafeChecked(matchedRadio, true);
          applyConfidenceHighlight(matchedRadio, instr.confidence);
          filledCount++;
        } else {
          skippedCount++;
          continue;
        }
      } else if (role === 'radiogroup') {
        const radioItems = Array.from(primaryEl.querySelectorAll('[role="radio"]')) as HTMLElement[];
        const prevSelected =
          radioItems
            .find((r) => r.getAttribute('aria-checked') === 'true')
            ?.textContent?.trim() || '';
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag: 'aria-radiogroup',
          type: 'radiogroup',
          previousValue: prevSelected,
        });

        const targetLower = instr.value.trim().toLowerCase();
        const match = radioItems.find((r) => {
          const text = (r.getAttribute('aria-label') || r.textContent || '').trim().toLowerCase();
          return text === targetLower || text.includes(targetLower);
        });
        if (match) {
          match.click();
          applyConfidenceHighlight(primaryEl, instr.confidence);
          filledCount++;
        } else {
          skippedCount++;
          continue;
        }
      } else if (role === 'listbox' || role === 'combobox') {
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag: `aria-${role}`,
          type: role,
          previousValue: primaryEl.textContent?.trim() || '',
        });
        const ok = await fillAriaListbox(primaryEl, instr.value);
        if (ok) {
          applyConfidenceHighlight(primaryEl, instr.confidence);
          filledCount++;
        } else {
          skippedCount++;
          continue;
        }
      } else if (tag === 'select') {
        const selectEl = primaryEl as HTMLSelectElement;
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag,
          type: 'select',
          previousValue: selectEl.value,
        });

        const targetLower = instr.value.trim().toLowerCase();
        const opts = Array.from(selectEl.options);
        const match =
          opts.find((o) => o.value.trim().toLowerCase() === targetLower) ||
          opts.find((o) => o.text.trim().toLowerCase() === targetLower) ||
          opts.find((o) => o.text.trim().toLowerCase().includes(targetLower));

        if (match) {
          selectEl.value = match.value;
          selectEl.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
          selectEl.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
          applyConfidenceHighlight(selectEl, instr.confidence);
          filledCount++;
        } else {
          skippedCount++;
          continue;
        }
      } else if (type === 'checkbox' || role === 'checkbox') {
        const inputEl = primaryEl as HTMLInputElement;
        const prevChecked =
          role === 'checkbox' ? primaryEl.getAttribute('aria-checked') === 'true' : inputEl.checked;
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag,
          type: 'checkbox',
          previousValue: prevChecked ? 'true' : 'false',
          previousChecked: prevChecked,
        });

        const shouldCheck = ['true', 'yes', '1', 'checked'].includes(instr.value.trim().toLowerCase());
        if (role === 'checkbox') {
          if (prevChecked !== shouldCheck) primaryEl.click();
        } else {
          setFrameworkSafeChecked(inputEl, shouldCheck);
        }
        applyConfidenceHighlight(primaryEl, instr.confidence);
        filledCount++;
      } else if (primaryEl.getAttribute('contenteditable') === 'true') {
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag: 'contenteditable',
          type: 'contenteditable',
          previousValue: primaryEl.textContent || '',
        });
        primaryEl.focus();
        primaryEl.textContent = instr.value;
        primaryEl.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: instr.value }));
        primaryEl.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        applyConfidenceHighlight(primaryEl, instr.confidence);
        filledCount++;
      } else if (primaryEl instanceof HTMLInputElement || primaryEl instanceof HTMLTextAreaElement) {
        undoSnapshot.push({
          index: instr.index,
          frameId,
          tag,
          type,
          previousValue: primaryEl.value,
        });
        setFrameworkSafeValue(primaryEl, instr.value);
        applyConfidenceHighlight(primaryEl, instr.confidence);
        filledCount++;
      } else {
        skippedCount++;
        continue;
      }

      const meta = fieldLabels[instr.index];
      filledAnswers.push({
        fieldIndex: instr.index,
        frameId,
        fieldLabel: meta?.label || `Field #${instr.index}`,
        fieldName: meta?.name,
        value: instr.value,
        confidence: instr.confidence,
        source: instr.source,
        stepUrl: window.location.href,
      });
    } catch (err) {
      console.warn('ApplyPilot failed to fill field', instr.index, err);
      skippedCount++;
    }
  }

  return {
    filledCount,
    skippedCount,
    undoSnapshot,
    filledAnswers,
  };
}

export function undoFillSnapshot(snapshot: UndoSnapshotItem[]): number {
  let reverted = 0;
  for (const item of snapshot) {
    const elements = findElementsByIndex(item.index);
    if (elements.length === 0) continue;
    const primaryEl = elements[0];

    try {
      if (item.type === 'radio') {
        const radios = elements as HTMLInputElement[];
        for (const r of radios) {
          setFrameworkSafeChecked(r, r.value === item.previousValue && item.previousValue !== '');
          clearHighlight(r);
        }
        reverted++;
      } else if (item.type === 'checkbox') {
        const inputEl = primaryEl as HTMLInputElement;
        if (primaryEl.getAttribute('role') === 'checkbox') {
          const cur = primaryEl.getAttribute('aria-checked') === 'true';
          if (cur !== Boolean(item.previousChecked)) primaryEl.click();
        } else {
          setFrameworkSafeChecked(inputEl, Boolean(item.previousChecked));
        }
        clearHighlight(primaryEl);
        reverted++;
      } else if (item.type === 'select') {
        const selectEl = primaryEl as HTMLSelectElement;
        selectEl.value = item.previousValue;
        selectEl.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        clearHighlight(selectEl);
        reverted++;
      } else if (item.type === 'contenteditable') {
        primaryEl.textContent = item.previousValue;
        primaryEl.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        clearHighlight(primaryEl);
        reverted++;
      } else if (primaryEl instanceof HTMLInputElement || primaryEl instanceof HTMLTextAreaElement) {
        setFrameworkSafeValue(primaryEl, item.previousValue);
        clearHighlight(primaryEl);
        reverted++;
      }
    } catch (err) {
      console.warn('ApplyPilot undo error:', err);
    }
  }
  return reverted;
}

export function highlightTargetField(index: number): boolean {
  const elements = findElementsByIndex(index);
  if (elements.length === 0) return false;
  const el = elements[0];
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const prevBoxShadow = el.style.boxShadow;
  el.style.boxShadow = '0 0 0 4px rgba(99, 102, 241, 0.65)';
  setTimeout(() => {
    el.style.boxShadow = prevBoxShadow;
  }, 1800);
  return true;
}

export function attachFileToFileInput(params: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
  category?: string;
}): {
  attached: boolean;
  targetLabel?: string;
} {
  const fileInputs = Array.from(
    document.querySelectorAll('input[type="file"]:not([disabled])')
  ) as HTMLInputElement[];

  if (fileInputs.length === 0) {
    return { attached: false };
  }

  const cat = (params.category || '').toLowerCase();
  const pattern =
    cat === 'cv'
      ? /cv|resume|curriculum/
      : cat === 'pitch'
      ? /deck|pitch|presentation|slides/
      : cat === 'transcript'
      ? /transcript|grade|academic/
      : /cover|letter|motivat|statement|document|additional/;

  const targetInput =
    fileInputs.find((inp) => {
      const meta = `${inp.name} ${inp.id} ${inp.getAttribute('aria-label') || ''} ${
        inp.closest('label, .form-group, .field')?.textContent || ''
      }`.toLowerCase();
      return pattern.test(meta);
    }) || fileInputs[0];

  let file: File;
  if (params.base64Data) {
    const binary = atob(params.base64Data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    file = new File([bytes], params.filename, {
      type: params.mimeType || 'application/octet-stream',
    });
  } else {
    file = new File([params.textContent || ''], params.filename, {
      type: params.mimeType || 'application/msword',
    });
  }

  const dt = new DataTransfer();
  dt.items.add(file);
  targetInput.files = dt.files;

  targetInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  targetInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  applyConfidenceHighlight(targetInput, 'high');
  targetInput.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const label =
    targetInput.getAttribute('aria-label') ||
    targetInput.name ||
    targetInput.id ||
    'File Upload';

  return { attached: true, targetLabel: label };
}

export function attachDocToFileInput(filename: string, docHtmlContent: string): {
  attached: boolean;
  targetLabel?: string;
} {
  return attachFileToFileInput({
    filename,
    mimeType: 'application/msword',
    textContent: docHtmlContent,
    category: 'cover_letter',
  });
}
