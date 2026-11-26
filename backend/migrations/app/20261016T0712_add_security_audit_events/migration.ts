#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/42fd05a5ab26e5e7123d8503c84bfc2c51aefc6ad048658af8faafca888c3865/contract';
import startContract from '../../snapshots/42fd05a5ab26e5e7123d8503c84bfc2c51aefc6ad048658af8faafca888c3865/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ff37aa012e12c4b4fc4cbffdc53922709c1931a016873b6e7029ad4891aa6922/contract';
import endContract from '../../snapshots/ff37aa012e12c4b4fc4cbffdc53922709c1931a016873b6e7029ad4891aa6922/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'securityAuditEvent',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actorUserId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('outcome', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requestId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('targetRoleId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'securityAuditEvent',
        index: 'securityAuditEvent_action_createdAt_idx_a6d20b4b',
        columns: ['action', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'securityAuditEvent',
        index: 'securityAuditEvent_actorUserId_createdAt_idx_bdb71afa',
        columns: ['actorUserId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'securityAuditEvent',
        index: 'securityAuditEvent_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
