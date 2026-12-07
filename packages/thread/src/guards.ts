/**
 * Prices the playbook can hold, as types (contract rule 2c, docs/product/19_sprint_contract.md):
 * - `FloorSafe`: a whole-rupee price proven to be at or above the floor.
 * - `SafePrice`: a `FloorSafe` price that is also proven to be in the option's AllowedNumbers
 *   (the numbers `checkDraft` accepts), so a draft can state it.
 *
 * Both are branded `bigint`s. The only way to make one is the checked constructors below, which
 * return null on a violation. A plain `bigint` does not type-check where these are required, and
 * test/contract.test.ts fails if any source file outside this one casts to a brand.
 */
import type { AllowedNumbers, LadderUnit } from '@molbhav/planner';

declare const FLOOR_SAFE: unique symbol;
declare const ALLOWED: unique symbol;

/** proven ≥ the floor */
export type FloorSafe = bigint & { readonly [FLOOR_SAFE]: true };
/** proven ≥ the floor and in AllowedNumbers, with its unit */
export type SafePrice = FloorSafe & { readonly [ALLOWED]: true };

/** the price, if it is at or above the floor; else null */
export const floorSafe = (price: bigint, floor: bigint): FloorSafe | null =>
  price >= floor ? (price as FloorSafe) : null;

/** the price, if it is at or above the floor and allowed in that unit; else null */
export const safePrice = (
  price: bigint,
  floor: bigint,
  allowed: AllowedNumbers,
  unit: LadderUnit,
): SafePrice | null =>
  price >= floor && allowed.prices.some((p) => p.rupees === price && p.unit === unit)
    ? (price as SafePrice)
    : null;
