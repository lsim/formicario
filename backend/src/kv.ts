// KV_PATH lets self-hosted deployments keep the database on a mounted volume
export const kv = await Deno.openKv(Deno.env.get('KV_PATH'));
