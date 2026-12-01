interface StoredRedirectRecord {
  click_id: string;
  target_url: string;
  sub_id: string;
  created_at: string;
}

const RESERVED_TOP_PATHS = new Set([
  'search',
  'cart',
  'checkout',
  'user',
  'buyer',
  'flash_sale',
  'mall',
  'daily_discover',
  'list',
  'm',
  'api',
]);

export function cleanShopeeOriginUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.hostname !== 'shopee.vn' && parsed.hostname !== 'www.shopee.vn') {
    throw new Error('Only shopee.vn URLs are permitted.');
  }
  const pathname = parsed.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') {
    throw new Error('Missing Shopee product or storefront path.');
  }

  const productMatch = pathname.match(/^\/product\/(\d+)\/(\d+)$/);
  if (productMatch) {
    return `https://shopee.vn/product/${productMatch[1]}/${productMatch[2]}`;
  }

  const itemMatch = pathname.match(/^\/(.+-i\.\d+\.\d+)$/);
  if (itemMatch) {
    return `https://shopee.vn/${itemMatch[1]}`;
  }

  const shopMatch = pathname.match(/^\/shop\/(\d+)$/);
  if (shopMatch) {
    return `https://shopee.vn/shop/${shopMatch[1]}`;
  }

  const segs = pathname.split('/').filter(Boolean);
  if (segs.length === 1 && !RESERVED_TOP_PATHS.has(segs[0].toLowerCase())) {
    return `https://shopee.vn/${segs[0]}`;
  }

  throw new Error('Unsupported Shopee URL path format.');
}

async function verifyBearerToken(authHeader: string | null, expectedSecret: string | undefined): Promise<boolean> {
  if (!authHeader || !expectedSecret || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice(7).trim();
  if (!provided) return false;

  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expectedSecret)),
  ]);
  const subtleWithTiming = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean;
  };
  if (typeof subtleWithTiming.timingSafeEqual === 'function') {
    return subtleWithTiming.timingSafeEqual(providedHash, expectedHash);
  }
  const a = new Uint8Array(providedHash);
  const b = new Uint8Array(expectedHash);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length && i < b.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

const DEFAULT_CLOAK_SECRET = 'buyskill_v2_cloak_key';

function base64UrlToBytes(token: string): Uint8Array {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (token.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length && i < b.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function decodeCompactTarget(compact: string): string {
  if (compact.startsWith('p:')) {
    const rest = compact.slice(2);
    const dot = rest.indexOf('.');
    if (dot > 0) {
      const shopId = rest.slice(0, dot);
      const itemId = rest.slice(dot + 1);
      if (/^\d+$/.test(shopId) && /^\d+$/.test(itemId)) {
        return `https://shopee.vn/product/${shopId}/${itemId}`;
      }
    }
  } else if (compact.startsWith('s:')) {
    const shopId = compact.slice(2);
    if (/^\d+$/.test(shopId)) {
      return `https://shopee.vn/shop/${shopId}`;
    }
  } else if (compact.startsWith('u:')) {
    const username = compact.slice(2);
    if (/^[a-zA-Z0-9._-]{3,64}$/.test(username)) {
      return `https://shopee.vn/${username}`;
    }
  }
  throw new Error('Invalid compact target in cloak token.');
}

async function unsealCloakTokenWebCrypto(
  token: string,
  secret: string,
): Promise<{ cleanOrigin: string; subId: string }> {
  const raw = base64UrlToBytes(token);
  if (raw.length < 15) {
    throw new Error('Malformed cloak token.');
  }

  const body = raw.subarray(0, raw.length - 8);
  const providedTag = raw.subarray(raw.length - 8);
  const encoder = new TextEncoder();

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const fullMac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, body));
  const expectedTag = fullMac.subarray(0, 8);

  if (!constantTimeBytesEqual(providedTag, expectedTag)) {
    throw new Error('Invalid cloak token signature.');
  }

  const nonceHex = bytesToHex(body.subarray(0, 4));
  const cipher = body.subarray(4);
  const plain = new Uint8Array(cipher.length);

  let blockIndex = 0;
  let block = new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(`${secret}:${nonceHex}:${blockIndex}`)),
  );
  for (let i = 0; i < cipher.length; i++) {
    const pos = i % 32;
    if (i > 0 && pos === 0) {
      blockIndex += 1;
      block = new Uint8Array(
        await crypto.subtle.digest('SHA-256', encoder.encode(`${secret}:${nonceHex}:${blockIndex}`)),
      );
    }
    plain[i] = cipher[i] ^ block[pos];
  }

  const decoded = new TextDecoder().decode(plain);
  const sep = decoded.lastIndexOf('|');
  if (sep <= 0) {
    throw new Error('Corrupted cloak payload.');
  }
  return {
    cleanOrigin: decodeCompactTarget(decoded.slice(0, sep)),
    subId: decoded.slice(sep + 1),
  };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        return Response.json({
          ok: true,
          mode: 'EDGE_REDIRECTOR',
          affiliate_id: env.SHOPEE_AFFILIATE_ID,
        });
      }

      if (request.method === 'POST' && url.pathname === '/api/links') {
        const registerToken = (env as unknown as Record<string, string | undefined>).REGISTER_TOKEN;
        const authorized = await verifyBearerToken(request.headers.get('Authorization'), registerToken);
        if (!authorized) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = (await request.json()) as {
          origin_url?: string;
          sub_id?: string;
        };

        if (!body.origin_url || !body.sub_id) {
          return Response.json({ error: 'origin_url and sub_id are required' }, { status: 400 });
        }

        const cleanOrigin = cleanShopeeOriginUrl(body.origin_url);
        const clickId = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const targetUrl = `${env.DIRECT_REDIRECT_BASE}?origin_link=${encodeURIComponent(cleanOrigin)}&affiliate_id=${encodeURIComponent(env.SHOPEE_AFFILIATE_ID)}&sub_id=${encodeURIComponent(body.sub_id)}`;

        const record: StoredRedirectRecord = {
          click_id: clickId,
          target_url: targetUrl,
          sub_id: body.sub_id,
          created_at: new Date().toISOString(),
        };

        await env.CLICK_STORE.put(`click:${clickId}`, JSON.stringify(record));

        console.log(
          JSON.stringify({
            event: 'edge_link_created',
            click_id: clickId,
            sub_id: body.sub_id,
          }),
        );

        return Response.json(
          {
            click_id: clickId,
            short_url: `${url.origin}/r/${clickId}`,
            target_url: targetUrl,
          },
          { status: 201 },
        );
      }

      if (request.method === 'GET' && url.pathname.startsWith('/p/')) {
        const slugAndToken = url.pathname.slice(3).trim();
        const dotIdx = slugAndToken.lastIndexOf('.');
        if (dotIdx <= 0 || dotIdx === slugAndToken.length - 1) {
          return Response.json({ error: 'Invalid cloaked product path' }, { status: 400 });
        }

        const slug = slugAndToken.slice(0, dotIdx);
        const token = slugAndToken.slice(dotIdx + 1);
        const secret =
          (env as unknown as Record<string, string | undefined>).CLOAK_SECRET ?? DEFAULT_CLOAK_SECRET;

        let unsealed: { cleanOrigin: string; subId: string };
        try {
          unsealed = await unsealCloakTokenWebCrypto(token, secret);
        } catch {
          return Response.json({ error: 'Link không hợp lệ hoặc đã hết hạn.' }, { status: 404 });
        }

        const targetUrl = `${env.DIRECT_REDIRECT_BASE}?origin_link=${encodeURIComponent(unsealed.cleanOrigin)}&affiliate_id=${encodeURIComponent(env.SHOPEE_AFFILIATE_ID)}&sub_id=${encodeURIComponent(unsealed.subId)}`;

        ctx.waitUntil(
          Promise.resolve().then(() => {
            console.log(
              JSON.stringify({
                event: 'edge_cloaked_redirect',
                slug,
                sub_id: unsealed.subId,
                country: (request as Request & { cf?: { country?: string } }).cf?.country ?? 'VN',
                timestamp: new Date().toISOString(),
              }),
            );
          }),
        );

        return new Response(null, {
          status: 302,
          headers: {
            Location: targetUrl,
            'Referrer-Policy': 'no-referrer',
            'Cache-Control': 'private, no-store, no-cache',
          },
        });
      }

      if (request.method === 'GET' && url.pathname.startsWith('/r/')) {
        const clickId = url.pathname.slice(3).trim();
        if (!clickId || !/^[a-zA-Z0-9_-]{4,32}$/.test(clickId)) {
          return Response.json({ error: 'Invalid click_id' }, { status: 400 });
        }

        const rawRecord = await env.CLICK_STORE.get(`click:${clickId}`);
        if (!rawRecord) {
          return Response.json({ error: 'Redirect target not found' }, { status: 404 });
        }

        const record = JSON.parse(rawRecord) as StoredRedirectRecord;

        ctx.waitUntil(
          Promise.resolve().then(() => {
            console.log(
              JSON.stringify({
                event: 'edge_click_redirect',
                click_id: record.click_id,
                sub_id: record.sub_id,
                country: (request as Request & { cf?: { country?: string } }).cf?.country ?? 'VN',
                timestamp: new Date().toISOString(),
              }),
            );
          }),
        );

        return new Response(null, {
          status: 302,
          headers: {
            Location: record.target_url,
            'Cache-Control': 'no-store',
          },
        });
      }

      return Response.json({ error: 'Not found' }, { status: 404 });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'edge_worker_error',
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return Response.json({ error: 'Internal Worker Error' }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
