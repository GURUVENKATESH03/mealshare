import type { PublicListing } from '../services/listings.ts';

/** Public summary only: never include pickup addresses, coordinates, or private messages. */
export function formatListingShare(listing: PublicListing, appUrl: string): string {
  const quantity = listing.quantity == null ? '' : `${listing.quantity} ${listing.quantity_unit ?? ''}`.trim();
  const expiry = Date.parse(listing.expiry_time);
  return [
    `Food available: ${listing.title}`,
    [quantity, listing.city].filter(Boolean).join(' · '),
    Number.isFinite(expiry) ? `Donor's use-by time: ${new Date(expiry).toLocaleString()}` : '',
    'Details are provided by the donor and availability may change.',
    `Find it on FoodSaver: ${appUrl}`,
  ].filter(Boolean).join('\n');
}
