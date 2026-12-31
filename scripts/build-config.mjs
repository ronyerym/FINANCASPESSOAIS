// Gera js/config.js a partir das variáveis de ambiente (Vercel / Netlify).
import { writeFileSync, mkdirSync, cpSync } from 'node:fs';
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
let secret = key?.startsWith('sb_secret_');
if (key?.split('.').length === 3) secret = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role !== 'anon';
if (secret) { console.error('ERRO: use a chave PÚBLICA (anon/publishable), nunca a secreta.'); process.exit(1); }
mkdirSync('dist', { recursive: true });
for (const f of ['index.html', 'style.css', 'responsive.css', 'js', 'assets']) cpSync(f, `dist/${f}`, { recursive: true });
if (url && key) writeFileSync('dist/js/config.js', `window.APP_CONFIG=${JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key })};\n`);
else console.warn('Variáveis ausentes: publicando o js/config.js do repositório.');
