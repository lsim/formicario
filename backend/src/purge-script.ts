import { kv } from './kv.ts';

async function purge() {
  const rows = kv.list({ prefix: [] });
  let counter = 0;
  for await (const row of rows) {
    await kv.delete(row.key);
    counter++;
  }
  console.log('purged', counter, 'rows');
}

purge().then();
