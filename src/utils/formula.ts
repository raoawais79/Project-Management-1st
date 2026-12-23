import type { CellValue, FieldDef, RecordRow } from '../types/workspace';

type FormulaPrimitive = string | number | boolean | null;

interface Token {
  type: 'number' | 'string' | 'ident' | 'op' | 'paren' | 'comma';
  value: string;
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        str += input[i];
        i += 1;
      }
      i += 1;
      tokens.push({ type: 'string', value: str });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] || ''))) {
      let num = '';
      while (i < input.length && /[0-9.]/.test(input[i])) {
        num += input[i];
        i += 1;
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch });
      i += 1;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (['>=', '<=', '==', '!=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (['+', '-', '*', '/', '>', '<', '?', ':'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i])) {
        id += input[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: id });
      continue;
    }
    i += 1;
  }
  return tokens;
}

function resolveFieldRefs(
  expr: string,
  fields: FieldDef[],
  record: RecordRow
): string {
  return expr.replace(/\{([^}]+)\}/g, (_, rawName: string) => {
    const target = rawName.trim().toLowerCase();
    const field = fields.find((f) => f.name.toLowerCase() === target);
    if (!field) return '0';
    const val = record.cells[field.id];
    if (val === null || val === undefined || val === '') {
      return field.type === 'number' || field.type === 'currency' || field.type === 'rating'
        ? '0'
        : '""';
    }
    if (typeof val === 'number' || typeof val === 'boolean') {
      return String(val);
    }
    if (Array.isArray(val)) {
      return JSON.stringify(val.join(', '));
    }
    return JSON.stringify(String(val));
  });
}

class FormulaParser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token | undefined {
    const t = this.tokens[this.pos];
    this.pos += 1;
    return t;
  }

  parse(): FormulaPrimitive {
    if (this.tokens.length === 0) return '';
    return this.parseTernary();
  }

  private parseTernary(): FormulaPrimitive {
    const cond = this.parseLogic();
    if (this.peek()?.type === 'op' && this.peek()?.value === '?') {
      this.consume();
      const truthy = this.parseTernary();
      if (this.peek()?.type === 'op' && this.peek()?.value === ':') {
        this.consume();
      }
      const falsy = this.parseTernary();
      return Boolean(cond) ? truthy : falsy;
    }
    return cond;
  }

  private parseLogic(): FormulaPrimitive {
    let left = this.parseCompare();
    while (this.peek()?.type === 'op' && (this.peek()?.value === '&&' || this.peek()?.value === '||')) {
      const op = this.consume()!.value;
      const right = this.parseCompare();
      left = op === '&&' ? Boolean(left) && Boolean(right) : Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseCompare(): FormulaPrimitive {
    let left = this.parseAddSub();
    while (
      this.peek()?.type === 'op' &&
      ['>', '<', '>=', '<=', '==', '!='].includes(this.peek()!.value)
    ) {
      const op = this.consume()!.value;
      const right = this.parseAddSub();
      switch (op) {
        case '>':
          left = Number(left) > Number(right);
          break;
        case '<':
          left = Number(left) < Number(right);
          break;
        case '>=':
          left = Number(left) >= Number(right);
          break;
        case '<=':
          left = Number(left) <= Number(right);
          break;
        case '==':
          left = String(left ?? '').toLowerCase() === String(right ?? '').toLowerCase();
          break;
        case '!=':
          left = String(left ?? '').toLowerCase() !== String(right ?? '').toLowerCase();
          break;
      }
    }
    return left;
  }

  private parseAddSub(): FormulaPrimitive {
    let left = this.parseMulDiv();
    while (this.peek()?.type === 'op' && (this.peek()?.value === '+' || this.peek()?.value === '-')) {
      const op = this.consume()!.value;
      const right = this.parseMulDiv();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`;
        } else {
          left = Number(left || 0) + Number(right || 0);
        }
      } else {
        left = Number(left || 0) - Number(right || 0);
      }
    }
    return left;
  }

  private parseMulDiv(): FormulaPrimitive {
    let left = this.parseUnary();
    while (this.peek()?.type === 'op' && (this.peek()?.value === '*' || this.peek()?.value === '/')) {
      const op = this.consume()!.value;
      const right = this.parseUnary();
      if (op === '*') {
        left = Number(left || 0) * Number(right || 0);
      } else {
        const denom = Number(right || 0);
        left = denom === 0 ? 0 : Number(left || 0) / denom;
      }
    }
    return left;
  }

  private parseUnary(): FormulaPrimitive {
    if (this.peek()?.type === 'op' && this.peek()?.value === '-') {
      this.consume();
      return -Number(this.parseUnary() || 0);
    }
    return this.parsePrimary();
  }

  private parsePrimary(): FormulaPrimitive {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.type === 'number') {
      this.consume();
      return Number(tok.value);
    }
    if (tok.type === 'string') {
      this.consume();
      return tok.value;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      this.consume();
      const val = this.parseTernary();
      if (this.peek()?.type === 'paren' && this.peek()?.value === ')') {
        this.consume();
      }
      return val;
    }
    if (tok.type === 'ident') {
      this.consume();
      const upper = tok.value.toUpperCase();
      if (upper === 'TRUE') return true;
      if (upper === 'FALSE') return false;
      if (this.peek()?.type === 'paren' && this.peek()?.value === '(') {
        this.consume();
        const args: FormulaPrimitive[] = [];
        while (this.peek() && !(this.peek()?.type === 'paren' && this.peek()?.value === ')')) {
          args.push(this.parseTernary());
          if (this.peek()?.type === 'comma') {
            this.consume();
          } else {
            break;
          }
        }
        if (this.peek()?.type === 'paren' && this.peek()?.value === ')') {
          this.consume();
        }
        return this.evalFunc(upper, args);
      }
      return tok.value;
    }
    this.consume();
    return null;
  }

  private evalFunc(name: string, args: FormulaPrimitive[]): FormulaPrimitive {
    switch (name) {
      case 'ROUND': {
        const num = Number(args[0] || 0);
        const dec = Math.max(0, Math.min(6, Number(args[1] || 0)));
        const factor = 10 ** dec;
        return Math.round(num * factor) / factor;
      }
      case 'IF':
        return Boolean(args[0]) ? (args[1] ?? '') : (args[2] ?? '');
      case 'CONCAT':
        return args.map((a) => (a ?? '').toString()).join('');
      case 'UPPER':
        return String(args[0] ?? '').toUpperCase();
      case 'LOWER':
        return String(args[0] ?? '').toLowerCase();
      case 'LEN':
        return String(args[0] ?? '').length;
      case 'ABS':
        return Math.abs(Number(args[0] || 0));
      case 'DAYS_UNTIL': {
        const target = Date.parse(String(args[0] || ''));
        if (Number.isNaN(target)) return 0;
        const diff = target - Date.now();
        return Math.ceil(diff / (1000 * 60 * 60 * 24));
      }
      default:
        return args[0] ?? '';
    }
  }
}

export function evaluateFormula(
  formula: string | undefined,
  fields: FieldDef[],
  record: RecordRow
): CellValue {
  if (!formula || !formula.trim()) return '';
  try {
    const resolved = resolveFieldRefs(formula, fields, record);
    const tokens = tokenize(resolved);
    const parser = new FormulaParser(tokens);
    const result = parser.parse();
    if (typeof result === 'number' && !Number.isFinite(result)) {
      return 0;
    }
    return result;
  } catch {
    return '#ERR';
  }
}
