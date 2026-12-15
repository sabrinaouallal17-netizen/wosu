// WOSU! - file uploads to Backblaze B2, for signed-in players only.
// The game asks this function for a one-time upload link (valid 15 minutes, for one file name), then sends the file
// straight to B2. The B2 key never reaches the browser.
//
// Secrets to set in Supabase (Edge Functions > Secrets):
//   B2_KEY_ID      the keyID of a B2 application key limited to the bucket
//   B2_APP_KEY     the applicationKey shown once when that key is made
//   B2_BUCKET      the bucket name
//   B2_ENDPOINT    the bucket's S3 endpoint, e.g. s3.eu-central-003.backblazeb2.com
//   MAX_UPLOAD_MB  optional, largest file allowed (default 300)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const env = (k: string) => Deno.env.get(k) || '';
const ENDPOINT = env('B2_ENDPOINT').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const BUCKET = env('B2_BUCKET');
const REGION = (ENDPOINT.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/) || [])[1] || 'us-west-004';
const MAX = (Number(env('MAX_UPLOAD_MB')) || 300) * 1024 * 1024;
const BASE = `https://${ENDPOINT}/${BUCKET}/`;
const aws = new AwsClient({ accessKeyId: env('B2_KEY_ID'), secretAccessKey: env('B2_APP_KEY'), service: 's3', region: REGION });

// file types the game uploads: maps, pictures, audio and video
const TYPES = /^(application\/(octet-stream|zip|x-zip-compressed|x-osu-beatmap-archive)|image\/(png|jpeg|gif|webp)|audio\/(mpeg|ogg|wav|x-wav)|video\/(mp4|webm))$/;
const safeName = (n: string) => (n || 'file').normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-80) || 'file';
const keyOf = (u: string) => (typeof u === 'string' && u.startsWith(BASE) ? decodeURIComponent(u.slice(BASE.length)) : null);
const urlOf = (key: string) => BASE + key.split('/').map(encodeURIComponent).join('/');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!ENDPOINT || !BUCKET || !env('B2_KEY_ID') || !env('B2_APP_KEY')) return json({ error: 'uploads are not set up on the server yet' }, 500);

  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: 'sign in to upload' }, 401);

  let body: { action?: string; name?: string; type?: string; size?: number; url?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400); }

  if (body.action === 'sign') {
    const size = Number(body.size) || 0; const type = String(body.type || 'application/octet-stream');
    if (size <= 0) return json({ error: 'empty file' }, 400);
    if (size > MAX) return json({ error: `this file is larger than ${Math.round(MAX / 1048576)} MB` }, 413);
    if (!TYPES.test(type)) return json({ error: 'this kind of file is not allowed' }, 415);
    const key = `${user.id}/${crypto.randomUUID()}-${safeName(String(body.name))}`;
    const signed = await aws.sign(new Request(urlOf(key) + '?X-Amz-Expires=900', { method: 'PUT' }), { aws: { signQuery: true } });
    return json({ uploadUrl: signed.url, url: urlOf(key) });
  }

  if (body.action === 'delete') {
    const key = keyOf(String(body.url || ''));
    if (!key) return json({ ok: true }); // not one of ours: nothing to do
    if (!key.startsWith(user.id + '/')) return json({ error: 'you can only delete your own files' }, 403);
    const r = await aws.fetch(urlOf(key), { method: 'DELETE' });
    return r.ok || r.status === 404 ? json({ ok: true }) : json({ error: 'delete failed' }, 502);
  }

  return json({ error: 'unknown action' }, 400);
});
