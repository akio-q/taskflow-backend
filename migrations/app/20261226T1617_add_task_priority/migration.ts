#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0d698ee69292af3a6f09e14360d0ded1ff40136f7ae2fad19d3caadd664a46c5/contract';
import endContract from '../../snapshots/0d698ee69292af3a6f09e14360d0ded1ff40136f7ae2fad19d3caadd664a46c5/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c3a8c587db93f5e8defa91e979d69ffe4523584cb52b990a2ec00d74a2794715/contract';
import startContract from '../../snapshots/c3a8c587db93f5e8defa91e979d69ffe4523584cb52b990a2ec00d74a2794715/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'tasks',
        column: col('priority', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
