import { describe, expect, it } from 'vitest';
import { createStarterKnowledgeBases } from '../src/lib/constants';
import { matchFieldsLocally } from '../src/lib/local-matcher';
import type { FormFieldDescriptor } from '../src/types/models';

describe('local-matcher', () => {
  it('matches deterministic contact fields and leaves essays unmatched', () => {
    const kb = createStarterKnowledgeBases('user_1', 'jane@example.com')[0];
    kb.structuredFields.fullName = 'Jane Doe';
    kb.structuredFields.firstName = 'Jane';
    kb.structuredFields.lastName = 'Doe';
    kb.structuredFields.phone = '+1-555-0199';
    kb.structuredFields.linkedin = 'https://linkedin.com/in/janedoe';

    const fields: FormFieldDescriptor[] = [
      {
        index: 0,
        tag: 'input',
        type: 'text',
        name: 'first_name',
        id: 'fname',
        label: 'First Name',
        placeholder: '',
        nearbyContext: '',
        required: true,
        currentValue: '',
      },
      {
        index: 1,
        tag: 'input',
        type: 'email',
        name: 'email',
        id: 'email',
        label: 'Email Address',
        placeholder: '',
        nearbyContext: '',
        required: true,
        currentValue: '',
      },
      {
        index: 2,
        tag: 'input',
        type: 'url',
        name: 'linkedin_url',
        id: 'li',
        label: 'LinkedIn Profile',
        placeholder: '',
        nearbyContext: '',
        required: false,
        currentValue: '',
      },
      {
        index: 3,
        tag: 'textarea',
        type: 'textarea',
        name: 'essay',
        id: 'essay',
        label: 'Why do you want this scholarship?',
        placeholder: '',
        nearbyContext: '',
        required: true,
        currentValue: '',
      },
    ];

    const res = matchFieldsLocally(fields, kb, false);
    expect(res.localMappings).toHaveLength(3);
    expect(res.localMappings[0].value).toBe('Jane');
    expect(res.localMappings[1].value).toBe('jane@example.com');
    expect(res.localMappings[2].value).toBe('https://linkedin.com/in/janedoe');
    expect(res.unmatchedFields).toHaveLength(1);
    expect(res.unmatchedFields[0].index).toBe(3);
  });

  it('respects overwritePrefilled=false', () => {
    const kb = createStarterKnowledgeBases('user_1', 'jane@example.com')[0];
    const fields: FormFieldDescriptor[] = [
      {
        index: 0,
        tag: 'input',
        type: 'email',
        name: 'email',
        id: 'email',
        label: 'Email',
        placeholder: '',
        nearbyContext: '',
        required: true,
        currentValue: 'existing@example.com',
      },
    ];

    const res = matchFieldsLocally(fields, kb, false);
    expect(res.localMappings).toHaveLength(0);
    expect(res.unmatchedFields).toHaveLength(0);
  });
});
