import { SENSITIVE_FIELD_REGEX, SENSITIVE_INPUT_TYPES } from '../lib/constants';
import type { FormFieldDescriptor } from '../types/models';

function isVisibleAndEditable(el: HTMLElement): boolean {
  if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) {
    return false;
  }
  if (el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-readonly') === 'true') {
    return false;
  }

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }

  // offsetParent is null for hidden elements AND position:fixed elements
  if (el.offsetParent === null && style.position !== 'fixed') {
    return false;
  }

  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isSensitiveOrCaptcha(el: HTMLElement): boolean {
  const input = el as HTMLInputElement;
  const type = (input.getAttribute('type') || input.type || '').toLowerCase();
  if (SENSITIVE_INPUT_TYPES.has(type)) return true;

  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
  if (autocomplete.startsWith('cc-')) return true;

  const nameId = `${input.name || ''} ${el.id || ''} ${autocomplete}`;
  if (SENSITIVE_FIELD_REGEX.test(nameId)) return true;

  if (el.closest('.g-recaptcha, .h-captcha, [data-sitekey]')) return true;
  return false;
}

function resolveLabel(el: HTMLElement): string {
  // 1. aria-labelledby
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent?.trim() || '')
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' ').replace(/\s+/g, ' ');
  }

  // 2. aria-label
  const ariaLabel = el.getAttribute('aria-label')?.trim();
  if (ariaLabel) return ariaLabel;

  // 3. Explicit <label for="id">
  if (el.id) {
    try {
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(el.id)
          : el.id.replace(/([^\w-])/g, '\\$1');
      const explicitLabel = document.querySelector(`label[for="${escapedId}"]`);
      const text = explicitLabel?.textContent?.replace(/\s+/g, ' ').trim();
      if (text) return text;
    } catch {
      // Ignore invalid CSS selector
    }
  }

  // 4. Wrapping <label>
  const parentLabel = el.closest('label');
  if (parentLabel) {
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, select, textarea, button').forEach((c) => c.remove());
    const text = clone.textContent?.replace(/\s+/g, ' ').trim();
    if (text) return text;
  }

  // 5. Nearest preceding heading / [role="heading"] / fieldset legend / Google Forms listitem
  const listItem = el.closest('[role="listitem"], .form-group, .field, .form-row');
  if (listItem) {
    const heading = listItem.querySelector(
      '[role="heading"], legend, label, .freebirdFormviewerComponentsQuestionBaseTitle, h1, h2, h3, h4'
    );
    if (heading && !heading.contains(el)) {
      const text = heading.textContent?.replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
  }

  const fieldset = el.closest('fieldset');
  if (fieldset) {
    const legend = fieldset.querySelector('legend');
    const text = legend?.textContent?.replace(/\s+/g, ' ').trim();
    if (text) return text;
  }

  // 6. Placeholder / name fallback
  const input = el as HTMLInputElement;
  return (input.placeholder || input.name || el.id || '').trim();
}

function resolveNearbyContext(el: HTMLElement): string {
  const parts: string[] = [];
  const fieldset = el.closest('fieldset');
  const legend = fieldset?.querySelector('legend')?.textContent?.replace(/\s+/g, ' ').trim();
  if (legend) parts.push(legend);

  const section = el.closest('section, form, [role="region"]');
  const heading = section?.querySelector('h1, h2, h3, h4')?.textContent?.replace(/\s+/g, ' ').trim();
  if (heading && heading !== legend) parts.push(heading);

  return parts.join(' — ').slice(0, 200);
}

function walkElements(root: Document | ShadowRoot, collector: HTMLElement[]): void {
  const tree = root.querySelectorAll('*');
  for (const node of tree) {
    if (node instanceof HTMLElement) {
      collector.push(node);
      if (node.shadowRoot) {
        walkElements(node.shadowRoot, collector);
      }
    }
  }
}

export function scanFormFields(root: Document = document): FormFieldDescriptor[] {
  const allElements: HTMLElement[] = [];
  walkElements(root, allElements);

  const fields: FormFieldDescriptor[] = [];
  const seenRadioNames = new Set<string>();
  const taggedElements = new Set<HTMLElement>();
  let indexCounter = 0;

  for (const el of allElements) {
    if (taggedElements.has(el)) continue;

    const tag = el.tagName.toLowerCase();
    const role = (el.getAttribute('role') || '').toLowerCase();
    const isContentEditable = el.getAttribute('contenteditable') === 'true';

    const isNativeControl =
      tag === 'input' || tag === 'textarea' || tag === 'select' || isContentEditable;
    const isAriaWidget =
      role === 'listbox' ||
      role === 'combobox' ||
      role === 'radiogroup' ||
      role === 'checkbox';

    if (!isNativeControl && !isAriaWidget) continue;
    if (!isVisibleAndEditable(el)) continue;
    if (isSensitiveOrCaptcha(el)) continue;

    // Handle native radio groups as a single descriptor
    if (tag === 'input' && (el as HTMLInputElement).type.toLowerCase() === 'radio') {
      const radio = el as HTMLInputElement;
      const groupName = radio.name || `anon_radio_${indexCounter}`;
      if (seenRadioNames.has(groupName)) continue;
      seenRadioNames.add(groupName);

      const groupRadios = allElements.filter(
        (cand) =>
          cand instanceof HTMLInputElement &&
          cand.type.toLowerCase() === 'radio' &&
          cand.name === radio.name
      ) as HTMLInputElement[];

      const idx = indexCounter++;
      const options: string[] = [];
      let currentValue = '';

      for (const r of groupRadios) {
        r.setAttribute('data-ap-idx', String(idx));
        taggedElements.add(r);
        const optLabel = resolveLabel(r) || r.value;
        if (optLabel) options.push(optLabel);
        if (r.checked) currentValue = optLabel;
      }

      fields.push({
        index: idx,
        tag: 'input',
        type: 'radio',
        name: groupName,
        id: radio.id || '',
        label: resolveNearbyContext(radio) || resolveLabel(radio) || groupName,
        placeholder: '',
        nearbyContext: resolveNearbyContext(radio),
        required: radio.required,
        currentValue,
        options,
      });
      continue;
    }

    // Handle ARIA radiogroup
    if (role === 'radiogroup') {
      const idx = indexCounter++;
      el.setAttribute('data-ap-idx', String(idx));
      taggedElements.add(el);

      const radioItems = Array.from(el.querySelectorAll('[role="radio"]')) as HTMLElement[];
      const options: string[] = [];
      let currentValue = '';
      for (const item of radioItems) {
        taggedElements.add(item);
        const optText = (item.getAttribute('aria-label') || item.textContent || '').trim();
        if (optText) {
          options.push(optText);
          if (item.getAttribute('aria-checked') === 'true') {
            currentValue = optText;
          }
        }
      }

      fields.push({
        index: idx,
        tag: 'aria-radiogroup',
        type: 'radiogroup',
        name: el.getAttribute('name') || '',
        id: el.id || '',
        label: resolveLabel(el),
        placeholder: '',
        nearbyContext: resolveNearbyContext(el),
        required: el.getAttribute('aria-required') === 'true',
        currentValue,
        options,
      });
      continue;
    }

    // Standard controls & ARIA listbox/combobox/checkbox
    const idx = indexCounter++;
    el.setAttribute('data-ap-idx', String(idx));
    taggedElements.add(el);

    const inputEl = el as HTMLInputElement;
    const type =
      tag === 'select'
        ? 'select'
        : tag === 'textarea'
        ? 'textarea'
        : isContentEditable
        ? 'contenteditable'
        : role || (inputEl.type || 'text').toLowerCase();

    let options: string[] | undefined;
    let currentValue = '';

    if (tag === 'select') {
      const selectEl = el as HTMLSelectElement;
      options = Array.from(selectEl.options)
        .map((o) => o.text.trim())
        .filter(Boolean);
      currentValue = selectEl.options[selectEl.selectedIndex]?.text.trim() || '';
    } else if (role === 'listbox' || role === 'combobox') {
      const optEls = Array.from(el.querySelectorAll('[role="option"]')) as HTMLElement[];
      if (optEls.length > 0) {
        options = optEls.map((o) => o.textContent?.trim() || '').filter(Boolean);
      }
      currentValue = el.textContent?.trim() || inputEl.value || '';
    } else if (type === 'checkbox' || role === 'checkbox') {
      const checked =
        role === 'checkbox' ? el.getAttribute('aria-checked') === 'true' : inputEl.checked;
      currentValue = checked ? 'true' : '';
    } else if (isContentEditable) {
      currentValue = el.textContent?.trim() || '';
    } else {
      currentValue = inputEl.value || '';
    }

    fields.push({
      index: idx,
      tag: isAriaWidget ? `aria-${role}` : isContentEditable ? 'contenteditable' : tag,
      type,
      name: inputEl.name || '',
      id: el.id || '',
      label: resolveLabel(el),
      placeholder: inputEl.placeholder || '',
      nearbyContext: resolveNearbyContext(el),
      required: Boolean(inputEl.required || el.getAttribute('aria-required') === 'true'),
      maxlength: inputEl.maxLength && inputEl.maxLength > 0 ? inputEl.maxLength : undefined,
      currentValue,
      options,
      autocomplete: el.getAttribute('autocomplete') || undefined,
    });

    if (fields.length >= 120) break;
  }

  return fields;
}
