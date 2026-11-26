#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/794d7a625ed4dd335d8643b877f2bedd4218c9753be8780c6d213dc92d1b7ad2/contract';
import startContract from '../../snapshots/794d7a625ed4dd335d8643b877f2bedd4218c9753be8780c6d213dc92d1b7ad2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e0be5695b4fabaf9d8efd46ded020773d1e8827bf3c45246d75fb513515f7e79/contract';
import endContract from '../../snapshots/e0be5695b4fabaf9d8efd46ded020773d1e8827bf3c45246d75fb513515f7e79/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'userDailyReviewSelection',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('localDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-temporal@1' } }),
          col('selectedWordIds', 'json', {
            notNull: true,
            default: lit('[]'),
            codecRef: { codecId: 'pg/json@1' },
          }),
          col('timeZone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'userDailyReviewSelection',
        constraint: 'userDailyReviewSelection_userId_localDate_key',
        columns: ['userId', 'localDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userDailyReviewSelection',
        index: 'userDailyReviewSelection_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'userDailyReviewSelection',
        foreignKey: {
          name: 'userDailyReviewSelection_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
