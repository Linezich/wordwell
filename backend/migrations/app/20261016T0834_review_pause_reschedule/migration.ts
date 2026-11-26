#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/794d7a625ed4dd335d8643b877f2bedd4218c9753be8780c6d213dc92d1b7ad2/contract';
import endContract from '../../snapshots/794d7a625ed4dd335d8643b877f2bedd4218c9753be8780c6d213dc92d1b7ad2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ff37aa012e12c4b4fc4cbffdc53922709c1931a016873b6e7029ad4891aa6922/contract';
import startContract from '../../snapshots/ff37aa012e12c4b4fc4cbffdc53922709c1931a016873b6e7029ad4891aa6922/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'userWordReviewState',
        column: col('pausedAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
