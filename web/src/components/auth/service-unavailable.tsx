import { Button } from '@/components/ui/button'
import { AuthShell } from './auth-shell'

export type ServiceUnavailableState = 'SignInServiceUnreachable'

// onRetry, when given, adds a Try again control that re-runs the check. Without it the screen has no control.
export function ServiceUnavailableScreen({ onRetry }: { state: ServiceUnavailableState; onRetry?: () => void }) {
  return (
    <AuthShell heading="Service unavailable" intro="We couldn’t reach the sign-in service. Try again in a moment.">
      {onRetry ? (
        <Button
          type="button"
          variant="outline"
          className="h-10 w-full text-[14px] focus-visible:ring-2 focus-visible:ring-ring/50"
          onClick={onRetry}
        >
          Try again
        </Button>
      ) : null}
    </AuthShell>
  )
}
