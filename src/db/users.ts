import { asc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { assistantMessages, consoleProfiles, gameLibrary, users } from './schema.ts';

export interface ConsoleStatePayload {
  displayName?: string;
  avatarColor?: string;
  avatarFace?: number | null;
  wallpaper?: string;
  settings?: Record<string, unknown>;
  downloads?: Record<string, string>;
  chat?: Array<{ from: string; text: string }>;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  provider?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        provider: provider ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          provider: provider ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to load user account. Please try again later.', { cause: error });
  }
}

export async function getUserConsoleState(
  uid: string,
  email: string,
  displayName?: string | null,
  provider?: string | null
) {
  try {
    const user = await getOrCreateUser(uid, email, displayName, provider);

    const [profile] = await db
      .select()
      .from(consoleProfiles)
      .where(eq(consoleProfiles.userId, user.id))
      .limit(1);

    const games = await db
      .select()
      .from(gameLibrary)
      .where(eq(gameLibrary.userId, user.id));

    const messages = await db
      .select()
      .from(assistantMessages)
      .where(eq(assistantMessages.userId, user.id))
      .orderBy(asc(assistantMessages.id))
      .limit(30);

    const downloads: Record<string, string> = {};
    for (const g of games) {
      downloads[g.gameTitle] = g.status;
    }

    return {
      user: {
        uid: user.uid,
        email: user.email,
        displayName: profile?.displayName ?? user.displayName ?? 'Player',
        provider: user.provider,
      },
      profile: profile
        ? {
            displayName: profile.displayName,
            avatarColor: profile.avatarColor,
            avatarFace: profile.avatarFace,
            wallpaper: profile.wallpaper,
            settings: profile.settingsJson ?? {},
          }
        : null,
      downloads,
      chat: messages.map((m) => ({
        from: m.sender,
        text: m.message,
      })),
    };
  } catch (error) {
    console.error('Database query failed in getUserConsoleState:', error);
    throw new Error('Failed to load console profile. Please try again later.', { cause: error });
  }
}

export async function saveUserConsoleState(
  uid: string,
  email: string,
  payload: ConsoleStatePayload,
  provider?: string | null
) {
  try {
    const user = await getOrCreateUser(uid, email, payload.displayName ?? null, provider);

    const safeDisplayName =
      typeof payload.displayName === 'string' && payload.displayName.trim()
        ? payload.displayName.trim().slice(0, 64)
        : user.displayName || 'Player';

    const safeAvatarColor =
      typeof payload.avatarColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(payload.avatarColor)
        ? payload.avatarColor
        : '#2b3a8f';

    const safeAvatarFace =
      typeof payload.avatarFace === 'number' && Number.isInteger(payload.avatarFace)
        ? payload.avatarFace
        : null;

    const safeWallpaper =
      typeof payload.wallpaper === 'string' && payload.wallpaper.trim()
        ? payload.wallpaper.trim().slice(0, 40)
        : 'circles';

    const safeSettings =
      payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)
        ? payload.settings
        : {};

    await db
      .insert(consoleProfiles)
      .values({
        userId: user.id,
        displayName: safeDisplayName,
        avatarColor: safeAvatarColor,
        avatarFace: safeAvatarFace,
        wallpaper: safeWallpaper,
        settingsJson: safeSettings,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: consoleProfiles.userId,
        set: {
          displayName: safeDisplayName,
          avatarColor: safeAvatarColor,
          avatarFace: safeAvatarFace,
          wallpaper: safeWallpaper,
          settingsJson: safeSettings,
          updatedAt: new Date(),
        },
      });

    if (payload.downloads && typeof payload.downloads === 'object') {
      for (const [gameTitle, status] of Object.entries(payload.downloads)) {
        if (status === 'done' && typeof gameTitle === 'string' && gameTitle.trim()) {
          await db
            .insert(gameLibrary)
            .values({
              userId: user.id,
              gameTitle: gameTitle.trim().slice(0, 100),
              status: 'done',
            })
            .onConflictDoUpdate({
              target: [gameLibrary.userId, gameLibrary.gameTitle],
              set: { status: 'done' },
            });
        }
      }
    }

    if (Array.isArray(payload.chat)) {
      const sanitizedChat = payload.chat
        .filter(
          (m) =>
            m &&
            (m.from === 'me' || m.from === 'ai') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-30);

      await db.delete(assistantMessages).where(eq(assistantMessages.userId, user.id));
      if (sanitizedChat.length > 0) {
        await db.insert(assistantMessages).values(
          sanitizedChat.map((m) => ({
            userId: user.id,
            sender: m.from,
            message: m.text.slice(0, 2000),
          }))
        );
      }
    }

    return { ok: true };
  } catch (error) {
    console.error('Database query failed in saveUserConsoleState:', error);
    throw new Error('Failed to save console profile. Please try again later.', { cause: error });
  }
}
