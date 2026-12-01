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
  const MAX_RICH_CHARS = 4000;
  const base = extractPageContext();

  const mainContainer =
    document.querySelector('main, article, [role="main"], .job-description, #job-description') ||
    document.body;

  const blocks: string[] = [];
  let budget = MAX_RICH_CHARS;
  const textEls = mainContainer.querySelectorAll('h1, h2, h3, p, li');

  for (const el of textEls) {
    if (budget <= 0) break;
    if (!isElementVisible(el)) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 15) continue;
    if (blocks.includes(text)) continue;
    const slice = text.slice(0, budget);
    blocks.push(slice);
    budget -= slice.length + 1;
  }

  return {
    ...base,
    description: blocks.join('\n').slice(0, MAX_RICH_CHARS) || base.description,
  };
}
