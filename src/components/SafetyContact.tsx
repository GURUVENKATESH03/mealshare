const address = import.meta.env.VITE_SAFETY_EMAIL?.trim();
const valid = typeof address === 'string' && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(address);

export function SafetyContact({ claimId, messageId }: { claimId?: string; messageId?: string }) {
  if (!valid) return messageId ? null : <p className="text-sm text-coffee-light">Pilot safety support is awaiting staffing.</p>;
  const subject = messageId ? `MealShare safety report: request ${claimId}, message ${messageId}` : 'MealShare safety concern';
  return <a className="text-sm font-semibold text-paprika underline" href={`mailto:${address}?subject=${encodeURIComponent(subject)}`}>{messageId ? 'Report this message by email' : 'Contact the pilot safety team'}</a>;
}
