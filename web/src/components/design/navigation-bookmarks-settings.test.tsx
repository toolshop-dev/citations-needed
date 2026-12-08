import { describe, expect, it } from 'vitest'
import * as dropdown from '@/components/ui/dropdown-menu'

// criterion 1: dropdown menu primitive built on @base-ui/react/menu
describe('criterion 1: ui/dropdown-menu exports', () => {
  it('exports DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem', () => {
    expect(dropdown.DropdownMenu).toBeTypeOf('function')
    expect(dropdown.DropdownMenuTrigger).toBeTypeOf('function')
    expect(dropdown.DropdownMenuContent).toBeTypeOf('function')
    expect(dropdown.DropdownMenuItem).toBeTypeOf('function')
  })
})
