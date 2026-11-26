#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8624483b74279e5d893e39f4973b8887ee1b06f59bec50e4479773231d0fad8e/contract';
import endContract from '../../snapshots/8624483b74279e5d893e39f4973b8887ee1b06f59bec50e4479773231d0fad8e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a58314e291198a2c38ea839feeb871986f292edea6971c525fa053693eecfb97/contract';
import startContract from '../../snapshots/a58314e291198a2c38ea839feeb871986f292edea6971c525fa053693eecfb97/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'userWord',
        column: col('removedAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
