import { type Block, isSettingKey, settingsRegistry, validateSettings } from '@3dmini/contracts';
import {
  type DbHandle,
  auditLogs,
  featureFlags,
  markets,
  pageVersions,
  pages,
  platformSettingVersions,
  platformSettings,
  publishEvent,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { rethrowDbError } from '../../common/db-errors.js';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import { MarketsService } from '../markets/markets.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** Admin write model for platform settings, flags, markets, pages and the audit viewer (S10). */
@Injectable()
export class AdminPlatformService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(MarketsService) private readonly marketsService: MarketsService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  // ------------------------------------------------------------------ settings
  async updateSetting(key: string, value: unknown, actor: string): Promise<{ version: number }> {
    if (!isSettingKey(key)) throw ProblemException.notFound(`Unknown setting ${key}`);
    const parsed = settingsRegistry[key].schema.safeParse(value);
    if (!parsed.success) {
      throw ProblemException.unprocessable(
        'Invalid value',
        parsed.error.issues.map((i) => ({ path: i.path.join('.') || key, message: i.message })),
      );
    }
    const next = { ...this.settings.all(), [key]: parsed.data };
    const errors = validateSettings(next);
    if (errors.length > 0) {
      throw ProblemException.unprocessable(
        'Setting breaks a platform rule',
        errors.map((message) => ({ path: key, message })),
      );
    }
    const result = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(platformSettings)
        .values({ key, value: parsed.data, version: 1 })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: {
            value: parsed.data,
            version: sql`${platformSettings.version} + 1`,
            updatedAt: new Date(),
          },
        })
        .returning({ version: platformSettings.version, value: platformSettings.value });
      if (!row) throw new Error('upsert failed');
      await tx
        .insert(platformSettingVersions)
        .values({ key, value: row.value, version: row.version });
      await this.audit.record(tx, {
        actor,
        action: 'setting.updated',
        entity: 'setting',
        entityId: key,
        diff: { value: parsed.data },
      });
      await publishEvent(tx, 'settings.setting_changed', key, { key, version: row.version });
      return { version: row.version };
    });
    await this.settings.reload();
    return result;
  }

  settingHistory(key: string) {
    return this.db
      .select()
      .from(platformSettingVersions)
      .where(eq(platformSettingVersions.key, key))
      .orderBy(desc(platformSettingVersions.version))
      .limit(50);
  }

  // --------------------------------------------------------------------- flags
  async setFlag(key: string, enabled: boolean, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(featureFlags)
        .set({ enabled, updatedAt: new Date() })
        .where(eq(featureFlags.key, key))
        .returning();
      if (updated.length === 0) throw ProblemException.notFound(`Unknown flag ${key}`);
      await this.audit.record(tx, {
        actor,
        action: enabled ? 'flag.enabled' : 'flag.disabled',
        entity: 'flag',
        entityId: key,
      });
    });
  }

  // ------------------------------------------------------------------- markets
  /**
   * ADR-0001 #5: a country can be enabled only with a valid EPR packaging registration.
   * Disabling is always allowed. The default market (PL) can never be disabled.
   */
  async updateMarket(
    code: string,
    input: { enabled: boolean; eprRegistrationId: string | null },
    actor: string,
  ): Promise<void> {
    const epr = input.eprRegistrationId?.trim() ? input.eprRegistrationId.trim() : null;
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(markets).where(eq(markets.countryCode, code)).limit(1);
      if (!row) throw ProblemException.notFound(`Unknown market ${code}`);
      if (input.enabled && !row.enabled && !epr) {
        throw ProblemException.unprocessable(
          'Enable a country only after its EPR packaging registration is stored',
          [{ path: 'eprRegistrationId', message: 'required to enable the market' }],
        );
      }
      if (code === 'PL' && !input.enabled)
        throw ProblemException.unprocessable('Poland is the default market and cannot be disabled');
      await tx
        .update(markets)
        .set({ enabled: input.enabled, eprRegistrationId: epr, updatedAt: new Date() })
        .where(eq(markets.countryCode, code));
      await this.audit.record(tx, {
        actor,
        action: 'market.updated',
        entity: 'market',
        entityId: code,
        diff: { enabled: input.enabled, eprRegistrationId: epr },
      });
    });
    this.marketsService.invalidate();
  }

  // --------------------------------------------------------------------- pages
  async listPages() {
    return this.db
      .select({
        id: pages.id,
        key: pages.key,
        publishAt: pages.publishAt,
        unpublishAt: pages.unpublishAt,
        published: sql<
          string[]
        >`coalesce((select array_agg(distinct pv.locale) from page_versions pv where pv.page_id = ${pages.id} and pv.status = 'published'), '{}')`,
        drafts: sql<
          string[]
        >`coalesce((select array_agg(distinct pv.locale) from page_versions pv where pv.page_id = ${pages.id} and pv.status = 'draft'), '{}')`,
        isPlaceholder: sql<boolean>`exists(select 1 from page_versions pv where pv.page_id = ${pages.id} and pv.status = 'published' and pv.is_placeholder)`,
      })
      .from(pages)
      .orderBy(asc(pages.key))
      .limit(500);
  }

  async createPage(key: string, actor: string): Promise<{ id: string }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx.insert(pages).values({ key }).returning({ id: pages.id });
        if (!row) throw new Error('insert failed');
        await this.audit.record(tx, {
          actor,
          action: 'page.created',
          entity: 'page',
          entityId: row.id,
          diff: { key },
        });
        return row;
      });
    } catch (error) {
      return rethrowDbError(error, 'Page');
    }
  }

  async getPage(id: string) {
    const [page] = await this.db.select().from(pages).where(eq(pages.id, id)).limit(1);
    if (!page) throw ProblemException.notFound('Page not found');
    const versions = await this.db
      .select()
      .from(pageVersions)
      .where(eq(pageVersions.pageId, id))
      .orderBy(asc(pageVersions.locale), desc(pageVersions.version))
      .limit(200);
    return { ...page, versions };
  }

  /** Saves the working draft for a locale (one draft per page and locale). */
  async saveDraft(
    pageId: string,
    locale: 'pl' | 'en',
    blocks: Block[],
    actor: string,
  ): Promise<{ versionId: string }> {
    return this.db.transaction(async (tx) => {
      const [page] = await tx
        .select({ id: pages.id })
        .from(pages)
        .where(eq(pages.id, pageId))
        .limit(1);
      if (!page) throw ProblemException.notFound('Page not found');
      const [draft] = await tx
        .select({ id: pageVersions.id })
        .from(pageVersions)
        .where(
          and(
            eq(pageVersions.pageId, pageId),
            eq(pageVersions.locale, locale),
            eq(pageVersions.status, 'draft'),
          ),
        )
        .limit(1);
      let versionId: string;
      if (draft) {
        await tx
          .update(pageVersions)
          .set({ blocks, isPlaceholder: false })
          .where(eq(pageVersions.id, draft.id));
        versionId = draft.id;
      } else {
        const [max] = await tx
          .select({ v: sql<number>`coalesce(max(${pageVersions.version}), 0)::int` })
          .from(pageVersions)
          .where(and(eq(pageVersions.pageId, pageId), eq(pageVersions.locale, locale)));
        const [row] = await tx
          .insert(pageVersions)
          .values({
            pageId,
            locale,
            version: (max?.v ?? 0) + 1,
            status: 'draft',
            blocks,
            isPlaceholder: false,
          })
          .returning({ id: pageVersions.id });
        if (!row) throw new Error('insert failed');
        versionId = row.id;
      }
      await this.audit.record(tx, {
        actor,
        action: 'page.draft_saved',
        entity: 'page',
        entityId: pageId,
        diff: { locale, blocks: blocks.length },
      });
      return { versionId };
    });
  }

  async publish(pageId: string, locale: 'pl' | 'en', actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [draft] = await tx
        .select({ id: pageVersions.id })
        .from(pageVersions)
        .where(
          and(
            eq(pageVersions.pageId, pageId),
            eq(pageVersions.locale, locale),
            eq(pageVersions.status, 'draft'),
          ),
        )
        .limit(1);
      if (!draft) throw ProblemException.unprocessable('No draft to publish for this language');
      await tx
        .update(pageVersions)
        .set({ status: 'archived' })
        .where(
          and(
            eq(pageVersions.pageId, pageId),
            eq(pageVersions.locale, locale),
            eq(pageVersions.status, 'published'),
          ),
        );
      await tx
        .update(pageVersions)
        .set({ status: 'published', publishedAt: new Date() })
        .where(eq(pageVersions.id, draft.id));
      const [page] = await tx
        .select({ key: pages.key })
        .from(pages)
        .where(eq(pages.id, pageId))
        .limit(1);
      await this.audit.record(tx, {
        actor,
        action: 'page.published',
        entity: 'page',
        entityId: pageId,
        diff: { locale },
      });
      await publishEvent(tx, 'pages.page_published', pageId, { pageId, key: page?.key ?? '' });
    });
  }

  /** Copies an older version into the working draft (version history restore). */
  async restore(pageId: string, versionId: string, actor: string): Promise<void> {
    const [version] = await this.db
      .select()
      .from(pageVersions)
      .where(and(eq(pageVersions.id, versionId), eq(pageVersions.pageId, pageId)))
      .limit(1);
    if (!version) throw ProblemException.notFound('Version not found');
    await this.saveDraft(pageId, version.locale as 'pl' | 'en', version.blocks as Block[], actor);
  }

  // --------------------------------------------------------------------- audit
  async auditLog(q: {
    entity?: string | undefined;
    entityId?: string | undefined;
    limit: number;
    offset: number;
  }) {
    const where = and(
      q.entity ? eq(auditLogs.entity, q.entity) : undefined,
      q.entityId ? eq(auditLogs.entityId, q.entityId) : undefined,
    );
    const items = await this.db
      .select()
      .from(auditLogs)
      .where(where)
      .orderBy(desc(auditLogs.id))
      .limit(q.limit)
      .offset(q.offset);
    const chain = await this.db.execute<{ broken: number }>(sql`
      SELECT count(*)::int AS broken FROM (
        SELECT prev_hash, lag(hash) OVER (ORDER BY id) AS expected FROM audit_logs
      ) t WHERE t.expected IS NOT NULL AND t.prev_hash IS DISTINCT FROM t.expected`);
    return { items, chainIntact: (chain.rows[0]?.broken ?? 0) === 0 };
  }
}
