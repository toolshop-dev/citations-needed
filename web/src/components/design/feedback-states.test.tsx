import { readFileSync } from 'node:fs'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EvidenceBadge } from '@/components/design/evidence-badge'
import * as badgeStories from '@/components/design/evidence-badge.stories'
import { composeStories } from '@storybook/react'
import { EVIDENCE_LABELS, EVIDENCE_TYPES, type EvidenceType } from '@/lib/claims'
import { FeedbackMessage, type FeedbackVariant } from '@/components/design/feedback-message'
import { ArgumentSkeletonRow } from '@/components/design/argument-skeleton-row'
import { StructuringProgress } from '@/components/design/structuring-progress'
import { SEARCH_STAGES, SearchProgress, type SearchStage } from '@/components/design/search-progress'

afterEach(() => cleanup())

const { AllValues } = composeStories(badgeStories)

// Same pattern the colour scan in src/stories uses.
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/i
const findColourLiterals = (text: string) =>
  text.split('\n').flatMap((line, i) => {
    const hit = line.match(COLOUR_LITERAL)
    return hit ? [`line ${i + 1}: ${hit[0]}`] : []
  })

const LABELS = ['Statistic needed', 'Source needed', 'Counter-argument', 'Logic gap', 'Assumption', 'Holds as stated']
const typeFor = (label: string): EvidenceType => EVIDENCE_TYPES.find((t) => EVIDENCE_LABELS[t] === label)!

describe('criterion 1: EvidenceBadge renders each value label in pen order', () => {
  it('renders each of the six labels', () => {
    // lib/claims orders its types differently from the pen; the set of labels is checked here.
    expect(EVIDENCE_TYPES.map((t) => EVIDENCE_LABELS[t]).sort()).toEqual([...LABELS].sort())
    for (const label of LABELS) {
      const { unmount } = render(<EvidenceBadge evidence={typeFor(label)} />)
      expect(screen.getByText(label)).toBeTruthy()
      unmount()
    }
  })

  it('AllValues story renders the six labels in pen order', () => {
    const { container } = render(<AllValues />)
    const rendered = Array.from(container.querySelectorAll('[data-slot="evidence-badge"]')).map((el) => el.textContent)
    expect(rendered).toEqual(LABELS)
  })
})

const SLUGS: Record<string, string> = {
  'Statistic needed': 'statistic',
  'Source needed': 'source',
  'Counter-argument': 'counter',
  'Logic gap': 'logic-gap',
  Assumption: 'assumption',
  'Holds as stated': 'holds-as-stated',
}

describe('criterion 2: each badge value uses its own wash and ink token classes', () => {
  for (const label of LABELS) {
    it(`${label} names its wash and ink tokens`, () => {
      const slug = SLUGS[label]
      const { container } = render(<EvidenceBadge evidence={typeFor(label)} />)
      const badge = within(container).getByText(label)
      expect(badge.className).toContain(`bg-parchment-${slug}-wash`)
      expect(badge.className).toContain(`text-parchment-${slug}-ink`)
      expect(badge.className).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/)
    })
  }
})

describe('criterion 5: SearchProgress shows the current step and the stage names', () => {
  const CURRENT: Record<SearchStage, string> = {
    planning: 'Planning searches…',
    searching: 'Searching OpenAlex…',
    selection: 'Choosing the best matches…',
  }
  const NAMES = ['Plan searches', 'Search OpenAlex', 'Choose matches']
  const STAGE_OF: Record<SearchStage, string> = {
    planning: 'Plan searches',
    searching: 'Search OpenAlex',
    selection: 'Choose matches',
  }

  for (const stage of SEARCH_STAGES) {
    it(`${stage} shows "${CURRENT[stage]}" and marks its stage as the step`, () => {
      render(<SearchProgress stage={stage} />)
      expect(screen.getByText(CURRENT[stage])).toBeTruthy()
      for (const name of NAMES) expect(screen.getByText(name)).toBeTruthy()
      const current = screen.getByText(STAGE_OF[stage]).closest('li')
      expect(current?.getAttribute('aria-current')).toBe('step')
      const others = NAMES.filter((n) => n !== STAGE_OF[stage])
      for (const name of others) {
        expect(screen.getByText(name).closest('li')?.hasAttribute('aria-current')).toBe(false)
      }
    })
  }
})

describe('criterion 6: SearchProgress is a status region with its explanation', () => {
  it('wraps the progress in role="status" and shows the stage explanation', () => {
    render(<SearchProgress stage="searching" />)
    const region = screen.getByRole('status')
    expect(region.textContent).toContain('Looking for relevant works in the scholarly index.')
  })

  it('shows the explanation for each stage', () => {
    const expl: Record<SearchStage, string> = {
      planning: 'Turning this claim and its evidence gap into search terms.',
      searching: 'Looking for relevant works in the scholarly index.',
      selection: 'Reviewing candidate works and available abstracts for this claim.',
    }
    for (const stage of SEARCH_STAGES) {
      const { unmount } = render(<SearchProgress stage={stage} />)
      expect(screen.getByText(expl[stage])).toBeTruthy()
      unmount()
    }
  })
})

describe('criterion 8: StructuringProgress shows the heading and the read-only line in a status region', () => {
  it('shows "Structuring argument…" and the read-only line inside role="status"', () => {
    render(<StructuringProgress />)
    const region = screen.getByRole('status')
    expect(within(region).getByText('Structuring argument…')).toBeTruthy()
    expect(
      within(region).getByText("Your text is read-only for now. Claims will appear below when they’re ready."),
    ).toBeTruthy()
  })
})

describe('criterion 10: ArgumentSkeletonRow renders two skeleton lines and a separator with token classes', () => {
  it('has two bg-parchment-skeleton lines, one bg-parchment-rule separator, and no inline colour', () => {
    const { container } = render(<ArgumentSkeletonRow />)
    const lines = container.querySelectorAll('.bg-parchment-skeleton')
    expect(lines.length).toBe(2)
    expect(container.querySelectorAll('.bg-parchment-rule').length).toBe(1)
    for (const el of container.querySelectorAll('[style]')) {
      expect(el.getAttribute('style')).not.toMatch(/#|rgb|hsl|background|color/i)
    }
  })
})

const NEW_FILES = [
  'src/components/design/evidence-badge.tsx',
  'src/components/design/search-progress.tsx',
  'src/components/design/structuring-progress.tsx',
  'src/components/design/argument-skeleton-row.tsx',
  'src/components/design/feedback-message.tsx',
  'src/components/design/evidence-badge.stories.tsx',
  'src/components/design/search-progress.stories.tsx',
  'src/components/design/structuring-progress.stories.tsx',
  'src/components/design/argument-skeleton-row.stories.tsx',
  'src/components/design/feedback-message.stories.tsx',
]

describe('criterion 14: the new components are inline, with no dialog, overlay or portal', () => {
  const renders: [string, () => React.ReactElement][] = [
    ['EvidenceBadge', () => <EvidenceBadge evidence="logic-gap" />],
    ['SearchProgress', () => <SearchProgress stage="selection" />],
    ['StructuringProgress', () => <StructuringProgress />],
    ['ArgumentSkeletonRow', () => <ArgumentSkeletonRow />],
    ['FeedbackMessage', () => <FeedbackMessage variant="noClaims" />],
  ]
  for (const [name, el] of renders) {
    it(`${name} renders no dialog, fixed overlay or portal`, () => {
      const before = document.body.children.length
      const { container } = render(el())
      expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull()
      expect(container.querySelector('.fixed, [aria-modal="true"]')).toBeNull()
      expect(document.body.children.length).toBe(before + 1)
    })
  }
})

describe('criterion 16: no colour literals in the new component and story files', () => {
  it('finds none', () => {
    const violations = NEW_FILES.flatMap((rel) =>
      findColourLiterals(readFileSync(`${process.cwd()}/${rel}`, 'utf8')).map((v) => `${rel} ${v}`),
    )
    expect(violations).toEqual([])
  })
})

describe('criterion 12: FeedbackMessage renders one message per variant, with a button only where the state has one', () => {
  const CASES: {
    variant: FeedbackVariant
    message: string
    action: string | null
    size: string
    colour: string
  }[] = [
    {
      variant: 'empty',
      message: 'No arguments yet. Start by creating a new argument.',
      action: null,
      size: 'text-sm',
      colour: 'text-parchment-muted-ink',
    },
    {
      variant: 'error',
      message: 'Could not load your arguments.',
      action: 'Try again',
      size: 'text-sm',
      colour: 'text-parchment-destructive-ink',
    },
    {
      variant: 'noClaims',
      message: 'No claims were found. Try adding more detail to the argument.',
      action: 'Edit argument',
      size: 'text-[13px]',
      colour: 'text-parchment-muted-ink',
    },
  ]

  for (const c of CASES) {
    it(`${c.variant}: one message at ${c.size}, colour ${c.colour}, action ${c.action ?? 'none'}`, () => {
      const onAction = vi.fn()
      const { container } = render(<FeedbackMessage variant={c.variant} onAction={onAction} />)
      const text = screen.getByText(c.message)
      expect(text.className).toContain(c.colour)
      expect(text.className).toContain(c.size)
      expect(container.querySelectorAll('p').length).toBe(1)
      const buttons = screen.queryAllByRole('button')
      if (c.action === null) {
        expect(buttons.length).toBe(0)
        return
      }
      expect(buttons.length).toBe(1)
      expect(buttons[0].textContent).toBe(c.action)
      buttons[0].click()
      expect(onAction).toHaveBeenCalledTimes(1)
    })
  }
})

describe('criterion A1: empty variant renders one message and no button', () => {
  it('has no button and exactly one paragraph', () => {
    const { container } = render(<FeedbackMessage variant="empty" onAction={vi.fn()} />)
    expect(screen.queryAllByRole('button').length).toBe(0)
    expect(container.querySelectorAll('p').length).toBe(1)
  })
})

describe('criterion A3: error variant button reads Try again and calls onAction', () => {
  it('renders Try again and calls onAction once', () => {
    const onAction = vi.fn()
    render(<FeedbackMessage variant="error" onAction={onAction} />)
    const button = screen.getByRole('button', { name: 'Try again' })
    button.click()
    expect(onAction).toHaveBeenCalledTimes(1)
  })
})

describe('criterion A4: empty and error messages are 14px, not 13px', () => {
  for (const variant of ['empty', 'error'] as const) {
    it(`${variant} message paragraph carries text-sm and not text-[13px]`, () => {
      const { container } = render(<FeedbackMessage variant={variant} />)
      const p = container.querySelector('p')!
      expect(p.className).toContain('text-sm')
      expect(p.className).not.toContain('text-[13px]')
    })
  }
})

describe('criterion A5: noClaims keeps its 13px message and its Edit argument button', () => {
  it('message is text-[13px] and the button reads Edit argument', () => {
    const { container } = render(<FeedbackMessage variant="noClaims" onAction={vi.fn()} />)
    expect(container.querySelector('p')!.className).toContain('text-[13px]')
    expect(screen.getByRole('button', { name: 'Edit argument' })).toBeTruthy()
  })
})
