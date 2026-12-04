export interface FoodSafetyDetails {
  description: string;
  foodType: string;
  preparedAt: string;
  allergens: string;
  storage: string;
  pickupWindow: string;
}

/** Validate the proposed pickup window for immediate feedback; the server must recheck it. */
export function validatePickupWindow(start: string, end: string, expiry: string, now = Date.now()): { start: string; end: string } {
  const startDate = new Date(start);
  const endDate = new Date(end);
  const expiryDate = new Date(expiry);
  if ([startDate, endDate, expiryDate].some(value => Number.isNaN(value.getTime()))) throw new Error('Choose valid pickup and expiry times.');
  if (endDate.getTime() <= now || startDate.getTime() >= endDate.getTime()) throw new Error('The pickup window must end in the future and after it starts.');
  if (endDate.getTime() > expiryDate.getTime()) throw new Error('The pickup window must end by the donor-provided use-by time.');
  return { start: startDate.toISOString(), end: endDate.toISOString() };
}

/** Keep donor-provided information together for the current listing API. */
export function formatFoodSafetyDetails(details: FoodSafetyDetails): string {
  const required = [details.description, details.foodType, details.allergens, details.storage, details.pickupWindow];
  if (required.some(value => !value.trim())) throw new Error('Complete the food, allergen, storage, and pickup information.');
  const prepared = details.preparedAt ? new Date(details.preparedAt) : null;
  if (prepared && (Number.isNaN(prepared.getTime()) || prepared.getTime() > Date.now())) throw new Error('Choose a valid preparation time that is not in the future.');
  const result = [details.description.trim(), `Food type: ${details.foodType.trim()}`, prepared && `Prepared at: ${prepared.toISOString()}`, `Ingredients and allergens (donor-provided): ${details.allergens.trim()}`, `Storage instructions (donor-provided): ${details.storage.trim()}`, `Pickup window: ${details.pickupWindow.trim()}`].filter(Boolean).join('\n\n');
  if (result.length > 5000) throw new Error('Food details must be 5,000 characters or fewer in total.');
  return result;
}
