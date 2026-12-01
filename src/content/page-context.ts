import type { PageContext } from '../types/models';

const MAX_CONTEXT_CHARS = 1500;

function isElementVisible(el: Element): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function collectShadowAwareElements(root: Element | Document | ShadowRoot, selector: string): Element[] {
  const results: Element[] = Array.from(root.querySelectorAll(selector));
  const all = root.querySelectorAll('*');
  for (const node of all) {
    if (node instanceof HTMLElement && node.shadowRoot) {
      results.push(...collectShadowAwareElements(node.shadowRoot, selector));
    }
  }
  return results;
}

function findActiveModalOrJobContainer(): Element {
  const modalSelectors = [
    '[role="dialog"]',
    '[aria-modal="true"]',
    'dialog[open]',
    '[class*="job-detail" i]',
    '[class*="jobDetail" i]',
    '[class*="job-description" i]',
    '[class*="jobDescription" i]',
    '[id*="job-description" i]',
    '[class*="modal" i]',
    '[class*="drawer" i]',
    '[class*="Drawer" i]',
  ].join(', ');

  const candidates = collectShadowAwareElements(document, modalSelectors).filter((el) => {
    if (!isElementVisible(el)) return false;
    const textLen = (el.textContent || '').trim().length;
    return textLen >= 120;
  });

  if (candidates.length > 0) {
    // Prefer explicit dialogs/modals or the last/topmost substantial job-detail container
    const dialogs = candidates.filter(
      (el) =>
        el.getAttribute('role') === 'dialog' ||
        el.getAttribute('aria-modal') === 'true' ||
        el.tagName.toLowerCase() === 'dialog'
    );
    if (dialogs.length > 0) {
      return dialogs[dialogs.length - 1];
    }
    return candidates[0];
  }

  return (
    document.querySelector('main, article, [role="main"]') ||
    document.body
  );
}

export function extractPageContext(): PageContext {
  const url = window.location.href;
  const title = document.title || '';

  const headingSet = new Set<string>();
  const headingEls = document.querySelectorAll('h1, h2');
  for (const el of headingEls) {
    if (!isElementVisible(el)) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && text.length <= 200) {
      headingSet.add(text);
    }
    if (headingSet.size >= 8) break;
  }

  const metaDesc =
    document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '';

  const introParts: string[] = [];
  if (metaDesc) introParts.push(metaDesc);

  const paragraphs = document.querySelectorAll('p');
  let charBudget = MAX_CONTEXT_CHARS - metaDesc.length;
  for (const p of paragraphs) {
    if (charBudget <= 0) break;
    if (!isElementVisible(p)) continue;
    const text = (p.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length >= 25) {
      const slice = text.slice(0, charBudget);
      introParts.push(slice);
      charBudget -= slice.length + 1;
    }
    if (introParts.length >= 4) break;
  }

  const description = introParts.join('\n').slice(0, MAX_CONTEXT_CHARS);

  return {
    url,
    title,
    headings: Array.from(headingSet),
    description,
  };
}

/**
 * Extracts a richer opportunity/job description (up to 4,000 chars)
 * when the user explicitly clicks "Scan Job / Opportunity Page".
 */
export function extractRichOpportunityContext(): PageContext {
  const MAX_RICH_CHARS = 4500;
  const base = extractPageContext();
  const container = findActiveModalOrJobContainer();

  const seen = new Set<string>();
  const blocks: string[] = [];
  let budget = MAX_RICH_CHARS;

  const textEls = collectShadowAwareElements(
    container,
    'h1, h2, h3, h4, p, li, dt, dd, span, div'
  );

  for (const el of textEls) {
    if (budget <= 0) break;
    if (!isElementVisible(el)) continue;

    // For generic div/span, only take leaf-ish blocks so we don't duplicate parent containers
    const tag = el.tagName.toLowerCase();
    if ((tag === 'div' || tag === 'span') && el.querySelector('p, li, h1, h2, h3, div')) {
      continue;
    }

    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 15 || seen.has(text)) continue;
    seen.add(text);

    const slice = text.slice(0, budget);
    blocks.push(slice);
    budget -= slice.length + 1;
  }

  const modalHeading =
    container.querySelector('h1, h2, [role="heading"]')?.textContent?.replace(/\s+/g, ' ').trim() ||
    '';

  return {
    ...base,
    title: modalHeading || base.title,
    description: blocks.join('\n').slice(0, MAX_RICH_CHARS) || base.description,
  };
}
