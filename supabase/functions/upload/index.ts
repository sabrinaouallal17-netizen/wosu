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
//   ALLOWED_ORIGINS optional, comma-separated sites allowed to call this (default: the GitHub Pages site + localhost)
//   MAX_FILES_HOUR optional, files per player per hour (default 30)
//   MAX_MB_DAY     optional, megabytes per player per day (default 2000)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const env = (k: string) => Deno.env.get(k) || '';
// only the game's own site may call this from a browser
const ORIGINS = (env('ALLOWED_ORIGINS') || 'https://sabrinaouallal17-netizen.github.io,http://localhost:8765').split(',').map((o) => o.trim()).filter(Boolean);
let CORS: Record<string, string> = {};
const corsFor = (req: Request) => {
  const o = req.headers.get('Origin') || '';
  return { 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'X-Content-Type-Options': 'nosniff' };
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const FILES_HOUR = Number(env('MAX_FILES_HOUR')) || 30;
const BYTES_DAY = (Number(env('MAX_MB_DAY')) || 2000) * 1024 * 1024;
const ENDPOINT = env('B2_ENDPOINT').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const BUCKET = env('B2_BUCKET');
const REGION = (ENDPOINT.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/) || [])[1] || 'us-west-004';
const MAX = (Number(env('MAX_UPLOAD_MB')) || 300) * 1024 * 1024;
const BASE = `https://${ENDPOINT}/${BUCKET}/`;
const aws = new AwsClient({ accessKeyId: env('B2_KEY_ID'), secretAccessKey: env('B2_APP_KEY'), service: 's3', region: REGION });

// file types the game uploads: maps, pictures, audio and video
const TYPES = /^(application\/(octet-stream|zip|x-zip-compressed|x-osu-beatmap-archive)|image\/(png|jpeg|gif|webp)|audio\/(mpeg|ogg|wav|x-wav)|video\/(mp4|webm))$/;
// the file name's extension has to match its declared kind (no "picture.png" that is really a web page)
const EXT: Record<string, RegExp> = { application: /.(osz|zip|osu|osb)$/i, image: /.(png|jpe?g|gif|webp)$/i, audio: /.(mp3|ogg|wav)$/i, video: /.(mp4|webm)$/i };
const safeName = (n: string) => (n || 'file').normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-80) || 'file';
const keyOf = (u: string) => (typeof u === 'string' && u.startsWith(BASE) ? decodeURIComponent(u.slice(BASE.length)) : null);
const urlOf = (key: string) => BASE + key.split('/').map(encodeURIComponent).join('/');

Deno.serve(async (req) => {
  CORS = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const origin = req.headers.get('Origin'); if (origin && !ORIGINS.includes(origin)) return json({ error: 'not allowed from this site' }, 403);
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!ENDPOINT || !BUCKET || !env('B2_KEY_ID') || !env('B2_APP_KEY')) return json({ error: 'uploads are not set up on the server yet' }, 500);

  // the game's public key comes with the request (works with both old 'anon' and new 'sb_publishable_' keys)
  const key = req.headers.get('apikey') || env('SUPABASE_ANON_KEY');
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const sb = createClient(env('SUPABASE_URL'), key, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false } });
  const { data: { user } } = token ? await sb.auth.getUser(token) : { data: { user: null } };
  if (!user) return json({ error: 'sign in to upload' }, 401);

  let body: { action?: string; name?: string; type?: string; size?: number; url?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400); }

  if (body.action === 'sign') {
    const size = Number(body.size) || 0; const type = String(body.type || 'application/octet-stream');
    if (size <= 0) return json({ error: 'empty file' }, 400);
    if (size > MAX) return json({ error: `this file is larger than ${Math.round(MAX / 1048576)} MB` }, 413);
    if (!TYPES.test(type)) return json({ error: 'this kind of file is not allowed' }, 415);
    const name = String(body.name || ''); const kind = type.split('/')[0];
    if (EXT[kind] && !EXT[kind].test(name)) return json({ error: 'the file name does not match its type' }, 415);
    // per-player limits, counted in the database (rows only the player and the server can see)
    const since = (ms: number) => new Date(Date.now() - ms).toISOString();
    const { count: lastHour } = await sb.from('upload_log').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since(3600e3));
    if ((lastHour || 0) >= FILES_HOUR) return json({ error: 'too many uploads: try again in an hour' }, 429);
    const { data: day } = await sb.from('upload_log').select('bytes').eq('user_id', user.id).gte('created_at', since(86400e3));
    if ((day || []).reduce((a: number, r: { bytes: number }) => a + Number(r.bytes), 0) + size > BYTES_DAY) return json({ error: 'daily upload limit reached: try again tomorrow' }, 429);
    const { error: logErr } = await sb.from('upload_log').insert({ bytes: size });
    if (logErr) return json({ error: /row-level|policy/i.test(logErr.message) ? 'your account cannot upload' : 'could not start the upload' }, 403);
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
