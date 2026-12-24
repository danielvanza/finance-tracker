import ErrorBanner from '../ErrorBanner'
import { describeApiError } from '../apiError'

const Section = ({ children }: { children: React.ReactNode }) => (
  <section className="section">
    <h2>Budget</h2>
    {children}
  </section>
)

/** Plan's Budget section around its panel; `busy` while another month is being fetched. */
export default function PlanShell({ children, busy }: { children: React.ReactNode; busy: boolean }) {
  return (
    <Section>
      <div className="panel setup-panel" aria-busy={busy}>
        {children}
      </div>
    </Section>
  )
}

/** The section while its first figures load, about as tall as it will be, so nothing on screen moves. */
export function PlanLoading() {
  return (
    <Section>
      <span className="skeleton bud-skeleton" aria-busy="true" aria-label="Loading the budget" />
    </Section>
  )
}

/** The section when a call failed, with "Try again" for all that failed. */
export function PlanFailed({ calls }: { calls: { error: Error | null; refetch: () => Promise<unknown> }[] }) {
  return (
    <Section>
      <ErrorBanner
        message={describeApiError(calls[0].error)}
        onRetry={() => {
          for (const call of calls) void call.refetch()
        }}
      />
    </Section>
  )
}
