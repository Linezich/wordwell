#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/57d37cfd15c2dc5c6c7881360d3aaff8c56822d8bdda2d98f347d685152d4527/contract';
import startContract from '../../snapshots/57d37cfd15c2dc5c6c7881360d3aaff8c56822d8bdda2d98f347d685152d4527/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a58314e291198a2c38ea839feeb871986f292edea6971c525fa053693eecfb97/contract';
import endContract from '../../snapshots/a58314e291198a2c38ea839feeb871986f292edea6971c525fa053693eecfb97/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'userDailyReviewSelection',
        constraint: 'userDailyReviewSelection_userId_localDate_key',
      }),
      this.addColumn({
        schema: 'public',
        table: 'userDailyReviewSelection',
        column: col('dayKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userDailyReviewSelection',
        column: col('policyVersion', 'int4', {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'userDailyReviewSelection',
        constraint: 'userDailyReviewSelection_userId_dayKey_key',
        columns: ['userId', 'dayKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'userDailyReviewSelection',
        index: 'userDailyReviewSelection_userId_localDate_idx_1868998a',
        columns: ['userId', 'localDate'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
