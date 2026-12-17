/** Customer-safe vehicle shape. Internal fields (acquisition cost, VIN-level ops data) never leave through this. */
export function publicVehicle(v: any) {
  return {
    id: v.id,
    stockId: v.stock_id,
    make: v.make,
    model: v.model,
    year: v.year,
    trim: v.trim,
    title: `${v.year} ${v.make} ${v.model}`,
    mileage: v.mileage,
    exteriorColor: v.exterior_color,
    bodyType: v.body_type,
    fuel: v.fuel,
    engine: v.engine,
    transmission: v.transmission,
    drivetrain: v.drivetrain,
    priceCents: v.price_cents,
    description: v.description,
    photos: v.photos ?? [],
    features: v.features ?? [],
    certified: v.certified,
    status: v.status,
    estimate: financeEstimate(v.price_cents),
  };
}

export function staffVehicle(v: any) {
  return {
    ...publicVehicle(v),
    vin: v.vin,
    acquisitionCostCents: v.acquisition_cost_cents,
    inspectionPassed: v.inspection_passed,
    publishedAt: v.published_at,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
    version: v.version,
  };
}

// Amounts are in centavos (₱1 = 100). Default: ₱100,000 down over 60 months.
export const DEFAULT_TERMS = { downPaymentCents: 10_000_000, termMonths: 60, aprPercent: 8.4 };

/** Illustrative amortised payment. Final terms come from the lender. */
export function financeEstimate(priceCents: number | null, terms = DEFAULT_TERMS) {
  if (!priceCents) return null;
  const principal = Math.max(priceCents - terms.downPaymentCents, 0);
  const r = terms.aprPercent / 100 / 12;
  const monthly = r === 0 ? principal / terms.termMonths : (principal * r) / (1 - Math.pow(1 + r, -terms.termMonths));
  return { ...terms, amountFinancedCents: principal, monthlyCents: Math.round(monthly) };
}

/** Publication checklist shown in the vehicle editor. All must pass before a listing goes live. */
export function publicationChecklist(v: any) {
  const items = [
    { key: 'details', label: 'Vehicle details complete', ok: Boolean(v.make && v.model && v.year && v.trim && v.mileage >= 0 && v.exterior_color && v.description) },
    { key: 'vin', label: 'VIN or chassis number added', ok: Boolean(v.vin) },
    { key: 'inspection', label: '150-point inspection passed', ok: Boolean(v.inspection_passed) },
    { key: 'pricing', label: 'Pricing reviewed', ok: Boolean(v.price_cents && v.price_cents > 0) },
    { key: 'photos', label: '3 gallery photos uploaded', ok: Array.isArray(v.photos) && v.photos.length >= 3 },
  ];
  return { items, ready: items.every((i) => i.ok) };
}
