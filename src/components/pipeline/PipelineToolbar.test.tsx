import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import PipelineToolbar from './PipelineToolbar';

type Props = ComponentProps<typeof PipelineToolbar>;

const props = {
  searchQuery: '', onSearchChange: vi.fn(),
  attentionFilter: 'all', onAttentionChange: vi.fn(), counts: {},
  productFilter: 'all', onProductChange: vi.fn(), productOptions: [],
  priorityFilter: 'all', onPriorityChange: vi.fn(),
  sourceFilter: 'all', onSourceChange: vi.fn(),
  sort: 'do_now', onSortChange: vi.fn(), filtersActive: false, onClear: vi.fn(),
  visibleCount: 17, totalCount: 17, openPipelineValue: 105000, weightedForecast: 30000, sourceRows: [],
  compact: false, onToggleCompact: vi.fn(),
} as unknown as Props;

const fold = () => screen.getByText('17 deals', { exact: false }).closest('details') as HTMLDetailsElement;

describe('the line under the Pipeline filters', () => {
  afterEach(cleanup);

  it('says the count and what it is worth, with the rest folded away', () => {
    render(<PipelineToolbar {...props} status={<p>Laya is up to date</p>} />);
    expect(fold().open).toBe(false);
    expect(fold().querySelector('summary')?.textContent).toBe('17 deals · ฿105,000');
    expect(fold().contains(screen.getByText('Laya is up to date'))).toBe(true);
    expect(fold().contains(screen.getByText(/Weighted forecast/))).toBe(true);
  });

  it('keeps something that needs fixing outside the fold', () => {
    render(<PipelineToolbar {...props} alert={<p>Replies are waiting</p>} />);
    expect(fold().contains(screen.getByText('Replies are waiting'))).toBe(false);
  });
});
