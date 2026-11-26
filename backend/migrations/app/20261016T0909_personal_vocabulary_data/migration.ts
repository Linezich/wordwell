#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/57d37cfd15c2dc5c6c7881360d3aaff8c56822d8bdda2d98f347d685152d4527/contract';
import endContract from '../../snapshots/57d37cfd15c2dc5c6c7881360d3aaff8c56822d8bdda2d98f347d685152d4527/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e0be5695b4fabaf9d8efd46ded020773d1e8827bf3c45246d75fb513515f7e79/contract';
import startContract from '../../snapshots/e0be5695b4fabaf9d8efd46ded020773d1e8827bf3c45246d75fb513515f7e79/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('importance', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('mnemonic', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('selfReportedKnown', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('usefulness', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('wantsToLearn', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
