import type { Context } from '@netlify/functions';
import { handleApiRequest } from '../../server/apiCore.ts';

export default async function handler(req: Request, context: Context): Promise<Response> {
  const url = new URL(req.url);
  const siteUrl = (process.env.URL || process.env.DEPLOY_PRIME_URL || url.origin).replace(
    /\/+$/,
    '',
  );

  return handleApiRequest(req, {
    isNetlify: true,
    siteUrl,
    clientIp: context.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown',
  });
}
