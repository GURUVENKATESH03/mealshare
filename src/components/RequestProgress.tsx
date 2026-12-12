export function RequestProgress({ status, started, pickupStatus }: { status: string; started: boolean; pickupStatus?: string | null }) {
  if (status === 'CANCELLED' || status === 'REJECTED') return <p className="mt-3 text-sm text-coffee-light">Request {status.toLowerCase()}</p>;
  const step = status === 'COMPLETED' || ['VERIFIED', 'COLLECTED', 'DELIVERED'].includes(pickupStatus ?? '') ? 3 : started ? 2 : status === 'APPROVED' ? 1 : 0;
  return <ol aria-label="Request progress" className="my-3 grid grid-cols-4 gap-1 text-xs">
    {['Requested', 'Approved', 'En route', 'Collected'].map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={`border-t-4 pt-2 ${index <= step ? 'border-basil font-semibold text-basil' : 'border-ivory-border text-coffee-light'}`}>
      <span className="sr-only">{index < step ? 'Completed: ' : index === step ? 'Current: ' : 'Upcoming: '}</span>{label}
    </li>)}
  </ol>;
}
