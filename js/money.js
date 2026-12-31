// Todo o dinheiro circula no aplicativo como CENTAVOS INTEIROS.
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const PCT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export const fmt = cents => BRL.format((cents || 0) / 100);
export const fmtPct = v => (Number.isFinite(v) ? PCT.format(v) + '%' : '—');
/** NUMERIC do banco ("1234.50" ou 1234.5) -> centavos */
export const toCents = v => Math.round(Number(v || 0) * 100);
/** centavos -> texto decimal exato para o banco */
export const toDecimal = cents => (cents / 100).toFixed(2);
/** Máscara: os dígitos digitados são centavos ("18000" -> 180,00). Sinal de menos é ignorado. */
export const parseMasked = text => Number(String(text).replace(/\D/g, '').slice(0, 11) || 0);
export const maskValue = cents => fmt(cents);
