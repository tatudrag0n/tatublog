// Cloudflare Pages Functions（全リクエスト通過）
// - /p/<記事キー> と ?p=<記事キー> のときだけ、index.html の <head> を記事専用の
//   OGP / Twitter カード用メタタグに差し替えて返す。それ以外は静的アセットをそのまま返す。
// - X（Twitterbot）などの SNS・検索クローラには、4MB の index.html ではなく
//   メタタグ＋最小限の本文だけの軽量HTML（数KB）を返す。クローラが途中で
//   取得を打ち切ってカードが出ない問題を避けるため。
import {
  renderArticlePage,
  renderCrawlerArticlePage,
  renderCrawlerHomePage,
  isCrawler
} from './_lib/og.js';


// セキュリティヘッダー。_headers は Pages Functions の応答には付かないため、
// middleware を通る応答にも同じ内容を付ける (静的アセット側は _headers が担当)。
const SECURITY_HEADERS = {
  'Access-Control-Allow-Origin': 'https://tech.mct-official.com',
  'Vary': 'Origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' https://cloudflareinsights.com; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Strict-Transport-Security': 'max-age=15552000',
};

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') return withSecurityHeaders(await next());

  const url = new URL(request.url);
  const looksLikeArticle =
    /\/p\/[^\/]+\/?$/.test(url.pathname) || url.searchParams.has('p');
  const crawler = isCrawler(request.headers.get('user-agent'));
  const isHome = url.pathname === '/' || url.pathname === '/index.html';

  if (!looksLikeArticle && !(crawler && isHome)) return withSecurityHeaders(await next());

  try {
    if (crawler) {
      const res = looksLikeArticle
        ? await renderCrawlerArticlePage(request, env, url)
        : await renderCrawlerHomePage(request, env, url);
      if (res) return withSecurityHeaders(res);
    } else if (looksLikeArticle) {
      const res = await renderArticlePage(request, env, url);
      if (res) return withSecurityHeaders(res);
    }
  } catch (e) {
    // 記事ページ生成に失敗しても、静的アセットにフォールバックして本文は必ず見せる
  }
  return withSecurityHeaders(await next());
}
