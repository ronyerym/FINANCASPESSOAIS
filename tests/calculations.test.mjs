import test from 'node:test';
import assert from 'node:assert/strict';
import { budget, situation, splitProportionally, sum } from '../js/calculations.js';
import { computeYear, annualSummary } from '../js/transfers.js';
import { parseMasked, toCents, toDecimal } from '../js/money.js';
import { monthAnalysis } from '../js/finance.js';

const R = v => v * 100;
const months = (o = {}) => Array.from({ length: 12 }, (_, i) =>
  ({ id: `m${i + 1}`, month: i + 1, salary: 0, dividends: 0, extra: 0, ...o[i + 1] }));
let n = 0;
const exp = (m, category, amount, extra = {}) =>
  ({ id: `e${n++}`, monthId: `m${m}`, category, description: 'x', amount: R(amount), ...extra });

test('1 — saldo positivo vai para fevereiro', () => {
  const y = computeYear(months({ 1: { salary: R(6000), dividends: R(500), extra: R(500) } }), [exp(1, 'fixas', 5000)]);
  assert.deepEqual([y[0].income, y[0].spent, y[0].balance], [R(7000), R(5000), R(2000)]);
  assert.equal(y[1].carryIn, R(2000));
  assert.equal(y[1].income, R(2000));
  assert.equal(y[2].carryIn, 0, 'fevereiro sem preenchimento não repassa saldo');
});
test('2 — saldo negativo vira lançamento em Outros', () => {
  const y = computeYear(months({ 1: { salary: R(6000) } }), [exp(1, 'outros', 7000)]);
  assert.equal(y[0].balance, R(-1000));
  assert.equal(y[1].totals.outros, R(1000));
  assert.equal(y[1].items[0].description, 'Saldo negativo transportado de janeiro');
  assert.equal(y[2].deficit, 0, 'mês não preenchido repassa zero');
});
test('3 — redistribuição 60/20/10/10', () => {
  const b = budget(R(6000), { fixas: R(2600), meninas: R(1000), investimentos: 0, outros: 0, lazer: 0 });
  assert.deepEqual(b.rows.map(r => r.adjustedPct), [60, 20, 10, 10]);
  assert.deepEqual(b.rows.map(r => r.originalLimit), [R(3000), R(1500), R(750), R(750)]);
});
test('4 — controle de lazer', () => {
  const l = budget(R(6000), { fixas: 0, meninas: 0, investimentos: 0, outros: 0, lazer: R(300) }).rows[3];
  assert.deepEqual([l.limit, l.spent, l.remaining, l.usage], [R(750), R(300), R(450), 40]);
});
test('6 — alteração retroativa recalcula a cadeia sem duplicar', () => {
  const m = months({ 1: { salary: R(5000) }, 2: { salary: R(5000) }, 3: { salary: R(5000) } });
  const base = [exp(1, 'fixas', 4000), exp(2, 'fixas', 4000), exp(3, 'fixas', 4000)];
  assert.equal(computeYear(m, base)[3].carryIn, R(3000));
  const y = computeYear(m, [...base, exp(1, 'lazer', 4000)]);
  assert.equal(y[0].balance, R(-3000));
  assert.equal(y[1].totals.outros, R(3000));
  assert.equal(y[1].balance, R(-2000));
  assert.equal(y[2].balance, R(-1000));
  assert.equal(y[3].deficit, R(1000));
  assert.equal(y[1].items.filter(e => e.isCarryover).length, 1);
});
test('linhas automáticas e excluídas do banco não são somadas de novo', () => {
  const y = computeYear(months({ 1: { salary: R(100) } }), [
    exp(1, 'fixas', 200), exp(2, 'outros', 100, { isCarryover: true }), exp(1, 'fixas', 999, { deleted: true })]);
  assert.equal(y[1].totals.outros, R(100));
});
test('acima de 100% do salário: crítico, sem percentual negativo', () => {
  const b = budget(R(1000), { fixas: R(1500), meninas: 0, investimentos: R(10), outros: 0, lazer: 0 });
  assert.equal(b.critical, true);
  assert.deepEqual(b.rows.map(r => r.limit), [R(1000), 0, 0, 0]);
  assert.equal(b.rows[1].status.key, 'over');
});
test('centavos nunca se perdem', () => {
  for (const s of [1, 3, 99999, 123457, 600001]) {
    const b = budget(s, { fixas: 0, meninas: 0, investimentos: 0, outros: 0, lazer: 0 });
    assert.equal(sum(b.rows.map(r => r.limit)), s);
    assert.equal(sum(splitProportionally(s, [25, 12.5, 12.5])), s);
  }
  assert.equal(toCents('0.1') + toCents('0.2'), 30);
  assert.equal(toDecimal(123450), '1234.50');
  assert.equal(parseMasked('-R$ 1.234,50'), 123450);
});
test('faixas de situação', () => {
  assert.deepEqual([70, 71, 90, 91, 100, 101].map(v => situation(v, 100).key), ['ok', 'warn', 'warn', 'near', 'near', 'over']);
});
test('totais anuais ignoram transferências', () => {
  const y = computeYear(months({ 1: { salary: R(100) }, 2: { salary: R(100) } }), [exp(1, 'fixas', 40), exp(2, 'fixas', 40)]);
  const s = annualSummary(y);
  assert.deepEqual([s.received, s.spent, s.balance], [R(200), R(80), R(120)]);
  assert.equal(y[1].balance, R(120));
});
test('texto de lazer ultrapassado em 15%', () => {
  const y = computeYear(months({ 1: { salary: R(6000) } }), [exp(1, 'lazer', 862.5)]);
  assert.match(monthAnalysis(y[0]).join(' '), /de lazer foi ultrapassado em 15%/);
});
