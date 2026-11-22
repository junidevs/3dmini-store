import {
  SETTING_KEYS,
  type SettingKey,
  type SettingValue,
  type SettingsValues,
  defaultSettings,
  isSettingKey,
  publicSettings,
  settingsRegistry,
} from '@3dmini/contracts';
import { type DbHandle, platformSettings } from '@3dmini/db';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type pg from 'pg';
import { DB } from '../../database/database.module.js';

/**
 * Read path of the settings registry (ADR-0015). Values are cached in memory and refreshed on
 * PostgreSQL NOTIFY `settings_changed`; a stored value that fails its schema falls back to the
 * registry default and is logged, so a bad row never takes the shop down.
 */
@Injectable()
export class SettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SettingsService.name);
  private values: SettingsValues = defaultSettings();
  private listener: pg.PoolClient | undefined;

  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  async onModuleInit(): Promise<void> {
    await this.reload();
    try {
      this.listener = await this.handle.pool.connect();
      await this.listener.query('LISTEN settings_changed');
      this.listener.on('notification', () => {
        this.reload().catch((error: unknown) => {
          this.logger.error(`settings reload failed: ${String(error)}`);
        });
      });
    } catch (error) {
      this.logger.warn(`LISTEN settings_changed unavailable: ${String(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.listener) {
      await this.listener.query('UNLISTEN *').catch(() => undefined);
      this.listener.release();
    }
  }

  async reload(): Promise<void> {
    const rows = await this.handle.db.select().from(platformSettings);
    const next = defaultSettings() as Record<SettingKey, unknown>;
    for (const row of rows) {
      if (!isSettingKey(row.key)) continue;
      const parsed = settingsRegistry[row.key].schema.safeParse(row.value);
      if (parsed.success) next[row.key] = parsed.data;
      else this.logger.error(`setting ${row.key} is invalid in the database - using default`);
    }
    this.values = next as SettingsValues;
  }

  get<K extends SettingKey>(key: K): SettingValue<K> {
    return this.values[key];
  }

  all(): SettingsValues {
    return structuredClone(this.values);
  }

  public(): Partial<SettingsValues> {
    return publicSettings(this.values);
  }

  describe(): {
    key: SettingKey;
    value: unknown;
    description: string;
    unit: string | null;
    ownerRole: string;
    public: boolean;
  }[] {
    return SETTING_KEYS.map((key) => {
      const def = settingsRegistry[key];
      return {
        key,
        value: this.values[key],
        description: def.description,
        unit: ('unit' in def ? def.unit : undefined) ?? null,
        ownerRole: def.ownerRole,
        public: def.public,
      };
    });
  }
}
