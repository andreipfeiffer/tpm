// Plain const arrays instead of enums: Node's type stripping can't run enums.
export const STATUSES = ["on hold", "started", "almost done", "finished", "paid", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

/** Work in progress: shown under the default "Active" tab. */
export const ACTIVE_STATUSES = ["on hold", "started", "almost done"] as const satisfies readonly Status[];
/** Done or dropped: listed newest status change first. */
export const ARCHIVED_STATUSES = ["finished", "paid", "cancelled"] as const satisfies readonly Status[];

export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

export function isActiveStatus(status: Status): boolean {
  return (ACTIVE_STATUSES as readonly Status[]).includes(status);
}

export const CURRENCIES = ["RON", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}
