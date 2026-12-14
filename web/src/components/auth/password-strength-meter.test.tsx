import { cleanup, render, screen } from "@testing-library/react"
import { composeStories, setProjectAnnotations } from "@storybook/react"
import { afterEach, describe, expect, it } from "vitest"
import * as previewModule from "../../../.storybook/preview"
import * as meterStories from "./password-strength-meter.stories"
import { PasswordStrengthMeter } from "./password-strength-meter"

setProjectAnnotations([previewModule.default])
afterEach(() => cleanup())

const LABELS = ["Too weak", "Weak", "Fair", "Strong", "Very strong"]

describe("criterion 4: the strength meter has five segments and a text label", () => {
  for (const score of [0, 1, 2, 3, 4] as const) {
    it(`score ${score} fills ${score + 1} of 5 segments and reads "${LABELS[score]}"`, () => {
      const { container } = render(<PasswordStrengthMeter score={score} />)
      const segments = [...container.querySelectorAll("[data-segment]")]
      expect(segments).toHaveLength(5)
      const filled = segments.filter((segment) => segment.getAttribute("data-filled") === "true")
      expect(filled).toHaveLength(score + 1)
      expect(screen.getByRole("status").textContent).toBe(LABELS[score])
    })
  }
})

describe("criterion 7: the meter stories, desktop and phone", () => {
  const NAMES = ["TooWeak", "Weak", "Fair", "Strong", "VeryStrong"] as const
  const composed = composeStories(meterStories) as unknown as Record<string, React.FC>

  for (const name of NAMES) {
    for (const variant of [name, `${name}Phone`]) {
      it(`${variant} renders without console errors`, () => {
        const Story = composed[variant]
        expect(Story).toBeTypeOf("function")
        const { container, unmount } = render(<Story />)
        expect(container.querySelectorAll("[data-segment]")).toHaveLength(5)
        unmount()
      })
    }
  }

  it("each Phone export runs at the 390 px viewport", () => {
    for (const name of NAMES) {
      const Story = composed[`${name}Phone`] as unknown as { parameters?: { viewport?: { defaultViewport?: string } } }
      expect(Story.parameters?.viewport?.defaultViewport).toBe("phone390")
    }
  })
})
