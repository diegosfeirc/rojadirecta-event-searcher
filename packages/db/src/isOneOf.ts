import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * Whether a text or uuid column is one of the values, however many they are.
 * They go in a single parameter: `inArray` takes one for each, and a query has
 * a limit.
 */
export const isOneOf = (column: PgColumn, values: readonly string[]): SQL =>
  sql`${column} = ANY(${sql.param(values)}::${sql.raw(column.getSQLType())}[])`;
