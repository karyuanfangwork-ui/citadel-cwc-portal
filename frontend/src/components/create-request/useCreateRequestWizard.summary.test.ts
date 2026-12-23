import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useCreateRequestWizard } from './useCreateRequestWizard';

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../services/api', () => ({ default: { get: async () => ({ data: {} }) } }));
vi.mock('../../services/entity.service', () => ({ entityService: { listActiveEntities: async () => [] } }));

it.each([
  ['GET_IT_HELP', 'Get IT Help'],
  ['EMAIL_MANAGEMENT', 'Email Management'],
  ['REPORT_SYSTEM_PROBLEM', 'System Problem'],
])('updates %s on description edits and truncates visible text only', async (code, prefix) => {
  const { result } = renderHook(() => useCreateRequestWizard('', '', 'it'));
  await act(async () => result.current.setSelectedRequestType({ code, formConfig: [] }));
  const edit = (description: string) => act(() => {
    result.current.setFormData(prev => ({ ...prev, description }));
  });
  const html = `<p>Can't open <a href="https://example.org/${'x'.repeat(150)}">A &amp; B</a>!</p><p>Details</p>`;
  edit(html);
  expect(result.current.autoSummary).toBe(`${prefix}: Can't open A & B!`);
  expect(result.current.formData.description).toBe(html);
  edit(`<p>${'z'.repeat(140)}</p>`);
  expect(result.current.autoSummary).toBe(`${prefix}: ${'z'.repeat(118 - prefix.length)}`);
  const beforeEmoji = 'x'.repeat(117 - prefix.length);
  edit(`<p>${beforeEmoji}😀</p>`);
  expect(result.current.autoSummary).toBe(`${prefix}: ${beforeEmoji}`);
  edit('<p><br></p>');
  expect(result.current.autoSummary).toBe('');
});
