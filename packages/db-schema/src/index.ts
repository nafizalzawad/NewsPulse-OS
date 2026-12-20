/**
 * Entry point for @newspulse/db-schema.
 */
export const DB_SCHEMA_PACKAGE = "@newspulse/db-schema" as const;
export type {
  CompositeTypes,
  Database,
  Enums,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from "./database.types.js";
