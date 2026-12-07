import { relations } from 'drizzle-orm';
import { integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  provider: text('provider'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const consoleProfiles = pgTable('console_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull(),
  avatarColor: text('avatar_color').notNull().default('#2b3a8f'),
  avatarFace: integer('avatar_face'),
  wallpaper: text('wallpaper').notNull().default('circles'),
  settingsJson: jsonb('settings_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const gameLibrary = pgTable(
  'game_library',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    gameTitle: text('game_title').notNull(),
    status: text('status').notNull().default('done'),
    installedAt: timestamp('installed_at').defaultNow(),
  },
  (table) => [uniqueIndex('game_library_user_title_idx').on(table.userId, table.gameTitle)]
);

export const assistantMessages = pgTable('assistant_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sender: text('sender').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(consoleProfiles, {
    fields: [users.id],
    references: [consoleProfiles.userId],
  }),
  games: many(gameLibrary),
  messages: many(assistantMessages),
}));

export const consoleProfilesRelations = relations(consoleProfiles, ({ one }) => ({
  user: one(users, {
    fields: [consoleProfiles.userId],
    references: [users.id],
  }),
}));

export const gameLibraryRelations = relations(gameLibrary, ({ one }) => ({
  user: one(users, {
    fields: [gameLibrary.userId],
    references: [users.id],
  }),
}));

export const assistantMessagesRelations = relations(assistantMessages, ({ one }) => ({
  user: one(users, {
    fields: [assistantMessages.userId],
    references: [users.id],
  }),
}));
