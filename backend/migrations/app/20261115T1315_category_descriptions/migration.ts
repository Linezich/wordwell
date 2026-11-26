#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8624483b74279e5d893e39f4973b8887ee1b06f59bec50e4479773231d0fad8e/contract';
import startContract from '../../snapshots/8624483b74279e5d893e39f4973b8887ee1b06f59bec50e4479773231d0fad8e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f698a20f2dddcf18dcbd2252c1f948f0b08c5935a36164497bc612de00f0543b/contract';
import endContract from '../../snapshots/f698a20f2dddcf18dcbd2252c1f948f0b08c5935a36164497bc612de00f0543b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'category',
        column: col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
