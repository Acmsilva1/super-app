import { describe, expect, it } from 'vitest';
import { ODONTO_TRATAMENTO_PARCELAS } from '../../features/financeiro/data/odontoTratamentoParcelas.js';
import { CARNES_PARA_ALERTA, buildCarneAlertMessage } from '../../features/financeiro/service/carneNextBoleto.js';
import { onlyDigits, renderItfFromLinhaDigitavel } from '../../features/financeiro/boletoFebraban.js';

function dv10(digits) {
  let total = 0;
  let weight = 2;
  for (const char of [...digits].reverse()) {
    const product = Number(char) * weight;
    total += product > 9 ? product - 9 : product;
    weight = weight === 2 ? 1 : 2;
  }
  return (10 - (total % 10)) % 10;
}

function dv11(digits) {
  let total = 0;
  let weight = 2;
  for (const char of [...digits].reverse()) {
    total += Number(char) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = 11 - (total % 11);
  return [0, 10, 11].includes(rest) ? 1 : rest;
}

describe('carnê boleto odonto tratamento', () => {
  it('tem 20 parcelas mensais de R$ 400,00 de 10/01/2027 a 10/08/2028', () => {
    expect(ODONTO_TRATAMENTO_PARCELAS).toHaveLength(20);
    ODONTO_TRATAMENTO_PARCELAS.forEach((row, index) => {
      const month = index + 1;
      const year = month <= 12 ? 2027 : 2028;
      const mm = String(((month - 1) % 12) + 1).padStart(2, '0');
      expect(row.numero).toBe(month);
      expect(row.vencimento).toBe('10/' + mm + '/' + year);
      expect(row.vencimentoIso).toBe(year + '-' + mm + '-10');
      expect(row.valor).toBe(400);
    });
    expect(ODONTO_TRATAMENTO_PARCELAS.reduce((sum, row) => sum + row.valor, 0)).toBe(8000);
  });

  it('tem linhas digitáveis únicas, com dígitos verificadores e valor válidos', () => {
    const linhas = new Set();
    for (const row of ODONTO_TRATAMENTO_PARCELAS) {
      const digits = onlyDigits(row.linhaDigitavel);
      expect(digits).toHaveLength(47);
      expect(digits.startsWith('461')).toBe(true);
      expect(dv10(digits.slice(0, 9))).toBe(Number(digits[9]));
      expect(dv10(digits.slice(10, 20))).toBe(Number(digits[20]));
      expect(dv10(digits.slice(21, 31))).toBe(Number(digits[31]));
      const barcode = digits.slice(0, 4) + digits[32] + digits.slice(33) + digits.slice(4, 9)
        + digits.slice(10, 20) + digits.slice(21, 31);
      expect(dv11(barcode.slice(0, 4) + barcode.slice(5))).toBe(Number(digits[32]));
      expect(Number(digits.slice(37))).toBe(Math.round(row.valor * 100));
      expect(() => renderItfFromLinhaDigitavel(row.linhaDigitavel)).not.toThrow();
      linhas.add(digits);
    }
    expect(linhas.size).toBe(20);
  });

  it('não carrega CPF nem links de fatura', async () => {
    const { readFile } = await import('node:fs/promises');
    const source = await readFile(new URL('../../features/financeiro/data/odontoTratamentoParcelas.js', import.meta.url), 'utf8');
    expect(source).not.toMatch(/cpf/i);
    expect(source).not.toMatch(/asaas\.com/i);
    expect(source).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
  });

  it('está no catálogo de alertas e avisa a partir de D-3 da primeira parcela', () => {
    const carne = CARNES_PARA_ALERTA.find((item) => item.id === 'odonto-tratamento');
    expect(carne).toMatchObject({
      titulo: 'boleto odonto tratamento',
      banco: 'Asaas',
      contrato: 'AMO SORRIR IMPLANTES',
    });
    expect(carne.parcelas).toBe(ODONTO_TRATAMENTO_PARCELAS);
    expect(buildCarneAlertMessage([], '2027-01-06', [carne])).toBeNull();
    const message = buildCarneAlertMessage([], '2027-01-07', [carne]);
    expect(message).toContain('Carnê · boleto odonto tratamento');
    expect(message).toContain('Asaas · AMO SORRIR IMPLANTES');
    expect(message).toMatch(/Parcela 1 · R\$\s400,00/);
    expect(message).toContain('Faltam 3 dias para o vencimento (10/01/2027).');
  });
});
