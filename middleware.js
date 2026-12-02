/*
 * 工作台门禁（EdgeOne Pages 边缘中间件）
 * - 鉴权在边缘节点完成，密码明文不出现在前端代码/仓库
 * - 仓库里只存 SHA-256 哈希；浏览器弹原生登录框，输一次即记住
 * - 修改密码：用 node -e "console.log(require('crypto').createHash('sha256').update('新密码').digest('hex'))"
 *   生成新哈希，替换下面 PASS_HASH，重新部署
 */
const USER = 'workbench';
const PASS_HASH = '1dc7ce89435a8c1c8e866c5850e0a1cebf3cb72159f4c5f1246bf658a008a857'; // 默认密码 workbench2026

async function sha256(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function middleware(context) {
  const auth = context.request.headers.get('Authorization') || '';
  if (auth.startsWith('Basic ')) {
    try {
      const decoded = atob(auth.slice(6));
      const sep = decoded.indexOf(':');
      const user = decoded.slice(0, sep);
      const pass = decoded.slice(sep + 1);
      if (user === USER && (await sha256(pass)) === PASS_HASH) {
        return context.next();
      }
    } catch (e) { /* 解析失败按未授权处理 */ }
  }
  return new Response('需要登录', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Workbench", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

export const config = { matcher: ['/:path*'] };
