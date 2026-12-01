import type { FillInstruction } from '../types/messages';
import type { FormFieldDescriptor, KnowledgeBase } from '../types/models';

export interface LocalMatchResult {
  localMappings: Array<FillInstruction & { frameId: number }>;
  unmatchedFields: FormFieldDescriptor[];
}

export function matchFieldsLocally(
  fields: FormFieldDescriptor[],
  kb: KnowledgeBase,
  overwritePrefilled: boolean
): LocalMatchResult {
  const sf = kb.structuredFields;
  const fullName =
    sf.fullName?.trim() ||
    [sf.firstName?.trim(), sf.lastName?.trim()].filter(Boolean).join(' ');

  const localMappings: Array<FillInstruction & { frameId: number }> = [];
  const unmatchedFields: FormFieldDescriptor[] = [];

  for (const field of fields) {
    // Skip fields that already have a value unless overwrite is enabled
    if (field.currentValue && field.currentValue.trim() !== '' && !overwritePrefilled) {
      continue;
    }

    // Never locally match complex widgets or textareas
    if (
      field.tag === 'textarea' ||
      field.tag === 'contenteditable' ||
      field.tag === 'select' ||
      field.tag.startsWith('aria-') ||
      field.type === 'radio' ||
      field.type === 'checkbox'
    ) {
      unmatchedFields.push(field);
      continue;
    }

    const haystack = `${field.autocomplete || ''} ${field.name} ${field.id} ${field.label} ${field.placeholder}`
      .toLowerCase()
      .replace(/[_-]+/g, ' ');

    let matchedValue: string | undefined;

    if (field.type === 'email' || /\b(e ?mail|email address)\b/.test(haystack)) {
      matchedValue = sf.email;
    } else if (field.type === 'tel' || /\b(phone|mobile|telephone|cell)\b/.test(haystack)) {
      matchedValue = sf.phone;
    } else if (/\b(first name|given name|fname)\b/.test(haystack) || field.autocomplete === 'given-name') {
      matchedValue = sf.firstName || (fullName ? fullName.split(' ')[0] : undefined);
    } else if (/\b(last name|family name|surname|lname)\b/.test(haystack) || field.autocomplete === 'family-name') {
      matchedValue =
        sf.lastName ||
        (fullName && fullName.includes(' ') ? fullName.split(' ').slice(1).join(' ') : undefined);
    } else if (
      /\b(full name|your name|applicant name|contact name|founder name)\b/.test(haystack) ||
      field.autocomplete === 'name'
    ) {
      matchedValue = fullName;
    } else if (/\blinkedin\b/.test(haystack)) {
      matchedValue = sf.linkedin;
    } else if (/\bgithub\b/.test(haystack)) {
      matchedValue = sf.github;
    } else if (/\b(twitter|x\.com)\b/.test(haystack)) {
      matchedValue = sf.twitter;
    } else if (/\b(website|portfolio|personal url|company url|homepage)\b/.test(haystack)) {
      matchedValue = sf.website;
    } else if (
      /\b(company name|startup name|organization|venture name|employer)\b/.test(haystack)
    ) {
      matchedValue = sf.organizationName;
    } else if (/\b(city|town)\b/.test(haystack) || field.autocomplete === 'address-level2') {
      matchedValue = sf.city;
    } else if (/\bcountry\b/.test(haystack) || field.autocomplete === 'country-name') {
      matchedValue = sf.country;
    } else if (/\b(street address|mailing address)\b/.test(haystack)) {
      matchedValue = sf.address;
    }

    if (matchedValue && matchedValue.trim() !== '') {
      localMappings.push({
        index: field.index,
        frameId: field.frameId ?? 0,
        value: matchedValue.trim(),
        confidence: 'high',
        source: 'local',
      });
    } else {
      unmatchedFields.push(field);
    }
  }

  return { localMappings, unmatchedFields };
}
