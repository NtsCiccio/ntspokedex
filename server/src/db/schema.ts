import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  role: text("role", { enum: ["admin", "member"] })
    .notNull()
    .default("member"),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const appSettings = sqliteTable("app_settings", {
  id: integer("id").primaryKey(),
  groupName: text("group_name").notNull(),
  openRegistration: integer("open_registration", { mode: "boolean" }).notNull().default(false),
  backupRetention: integer("backup_retention").notNull().default(14),
  serverEpoch: text("server_epoch").notNull(),
  minAppVersion: text("min_app_version").notNull(),
  setupCodeHash: text("setup_code_hash"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const backupRuns = sqliteTable("backup_runs", {
  id: text("id").primaryKey(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["running", "success", "failed"] }).notNull(),
  filename: text("filename"),
  size: integer("size"),
  trigger: text("trigger", { enum: ["auto", "admin"] }).notNull(),
  error: text("error"),
});

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  usedBy: text("used_by").references(() => user.id, { onDelete: "set null" }),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const userSyncState = sqliteTable("user_sync_state", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  currentRevision: integer("current_revision").notNull().default(0),
});

export const syncMutations = sqliteTable(
  "sync_mutations",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mutationId: text("mutation_id").notNull(),
    appliedAt: integer("applied_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.mutationId] })],
);

export const collections = sqliteTable("collections", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  rev: integer("rev").notNull().default(0),
});

export const pokemonEntries = sqliteTable(
  "pokemon_entries",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    dexId: integer("dex_id").notNull(),
    form: text("form").notNull().default(""),
    shiny: integer("shiny", { mode: "boolean" }).notNull().default(false),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    rev: integer("rev").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.collectionId, table.dexId, table.form, table.shiny] })],
);

export const cardEntries = sqliteTable(
  "card_entries",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    cardId: text("card_id").notNull(),
    variant: text("variant").notNull().default(""),
    language: text("language").notNull().default(""),
    condition: text("condition").notNull().default(""),
    quantity: integer("quantity").notNull().default(0),
    dexIds: text("dex_ids").notNull().default("[]"),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    rev: integer("rev").notNull().default(0),
  },
  (table) => [
    primaryKey({
      columns: [table.collectionId, table.cardId, table.variant, table.language, table.condition],
    }),
  ],
);

export const wishlistEntries = sqliteTable(
  "wishlist_entries",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["pokemon", "card"] }).notNull(),
    itemKey: text("item_key").notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    rev: integer("rev").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.collectionId, table.kind, table.itemKey] })],
);

export const collectionShares = sqliteTable(
  "collection_shares",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.collectionId, table.userId] })],
);

export const schema = {
  user,
  session,
  account,
  verification,
  appSettings,
  backupRuns,
  invites,
  userSyncState,
  syncMutations,
  collections,
  pokemonEntries,
  cardEntries,
  wishlistEntries,
  collectionShares,
};
