export interface NumericSpecLike {
  value?: number;
  tolerance?: number;
  tolerance_type?: string;
  min?: number;
  max?: number;
  unit?: string;
  display_answer?: string;
}

export type NumericParseResult =
  | { ok: true; value: number; isExpression: boolean }
  | { ok: false; empty?: boolean; error: string };

type Token =
  | { type: 'number'; value: number; raw: string }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' | '%' | '√' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E
};

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  sqrt: ([x]) => Math.sqrt(x),
  cbrt: ([x]) => Math.cbrt(x),
  abs: ([x]) => Math.abs(x),
  ln: ([x]) => Math.log(x),
  log: (args) => {
    if (args.length === 2) {
      return Math.log(args[0]) / Math.log(args[1]);
    }
    return Math.log10(args[0]);
  },
  log10: ([x]) => Math.log10(x),
  log2: ([x]) => Math.log2(x),
  exp: ([x]) => Math.exp(x),
  sin: ([x]) => Math.sin(x),
  cos: ([x]) => Math.cos(x),
  tan: ([x]) => Math.tan(x),
  asin: ([x]) => Math.asin(x),
  acos: ([x]) => Math.acos(x),
  atan: ([x]) => Math.atan(x),
  sinh: ([x]) => Math.sinh(x),
  cosh: ([x]) => Math.cosh(x),
  tanh: ([x]) => Math.tanh(x),
  floor: ([x]) => Math.floor(x),
  ceil: ([x]) => Math.ceil(x),
  round: ([x]) => Math.round(x),
  deg: ([x]) => (x * Math.PI) / 180
};

const PLAIN_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function normalizeUnicode(raw: string): string {
  return raw
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/τ/g, 'tau');
}

function tokenize(input: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal (supports thousands commas like 1,000.5 and scientific notation like 1.5e-3)
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < input.length && input[i + 1] >= '0' && input[i + 1] <= '9')) {
      const start = i;
      let hasDot = false;

      if (ch === '.') {
        hasDot = true;
        i++;
        while (i < input.length && input[i] >= '0' && input[i] <= '9') i++;
      } else {
        while (i < input.length && input[i] >= '0' && input[i] <= '9') i++;
        // Optional thousands-grouped commas: ,DDD not followed by another digit
        while (
          i + 3 < input.length &&
          input[i] === ',' &&
          input[i + 1] >= '0' &&
          input[i + 1] <= '9' &&
          input[i + 2] >= '0' &&
          input[i + 2] <= '9' &&
          input[i + 3] >= '0' &&
          input[i + 3] <= '9' &&
          !(i + 4 < input.length && input[i + 4] >= '0' && input[i + 4] <= '9')
        ) {
          i += 4;
        }
        if (i < input.length && input[i] === '.') {
          hasDot = true;
          i++;
          while (i < input.length && input[i] >= '0' && input[i] <= '9') i++;
        }
      }

      // Reject double decimal points like "3..14" or "3.1.4"
      if (i < input.length && input[i] === '.') {
        return { ok: false, error: 'Malformed decimal number.' };
      }

      // Optional scientific notation exponent: e[+-]?digits (only if followed by valid exponent digits)
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        let expIdx = i + 1;
        if (expIdx < input.length && (input[expIdx] === '+' || input[expIdx] === '-')) {
          expIdx++;
        }
        const digitStart = expIdx;
        while (expIdx < input.length && input[expIdx] >= '0' && input[expIdx] <= '9') {
          expIdx++;
        }
        if (expIdx > digitStart) {
          i = expIdx;
        }
      }

      const raw = input.slice(start, i);
      const cleaned = raw.replace(/,/g, '');
      const parsed = Number(cleaned);
      if (!Number.isFinite(parsed)) {
        return { ok: false, error: `Invalid number "${raw}".` };
      }
      if (hasDot && cleaned === '.') {
        return { ok: false, error: 'Malformed decimal number.' };
      }
      tokens.push({ type: 'number', value: parsed, raw });
      continue;
    }

    // Identifier (constant or function name)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      i++;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i++;
      tokens.push({ type: 'ident', name: input.slice(start, i).toLowerCase() });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%' || ch === '√') {
      tokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    return { ok: false, error: `Unexpected character "${ch}".` };
  }

  return { ok: true, tokens };
}

function canStartImplicitMul(tok: Token | undefined): boolean {
  if (!tok) return false;
  return tok.type === 'lparen' || tok.type === 'ident' || (tok.type === 'op' && tok.op === '√');
}

/**
 * Safely parses a numeric string or arithmetic expression (decimals, scientific notation,
 * fractions, percentages, constants like pi/e, and standard functions like sqrt/ln/sin)
 * without using eval or Function.
 */
export function parseNumericExpression(raw: string): NumericParseResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, empty: true, error: 'Enter a numeric value or expression.' };
  }

  const normalized = normalizeUnicode(trimmed);
  const tokenized = tokenize(normalized);
  if (!tokenized.ok) {
    return tokenized;
  }

  const tokens = tokenized.tokens;
  if (tokens.length === 0) {
    return { ok: false, empty: true, error: 'Enter a numeric value or expression.' };
  }

  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.op === '+' || tok.op === '-')) {
        consume();
        const right = parseTerm();
        left = tok.op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.op === '*' || tok.op === '/')) {
        consume();
        const right = parseUnary();
        if (tok.op === '/') {
          if (right === 0) {
            throw new Error('Division by zero.');
          }
          left = left / right;
        } else {
          left = left * right;
        }
      } else if (canStartImplicitMul(tok)) {
        // Implicit multiplication (e.g. 2pi, 2(3+1), (1+2)(3+4), 2sqrt(3))
        const right = parseUnary();
        left = left * right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok && tok.type === 'op' && (tok.op === '+' || tok.op === '-' || tok.op === '√')) {
      consume();
      const val = parseUnary();
      if (tok.op === '-') return -val;
      if (tok.op === '√') {
        if (val < 0) throw new Error('Square root of a negative number.');
        return Math.sqrt(val);
      }
      return val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    const tok = peek();
    if (tok && tok.type === 'op' && tok.op === '^') {
      consume();
      // Right-associative exponent allowing unary signs like 2^-3
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && tok.op === '%') {
        consume();
        val = val / 100;
      } else {
        break;
      }
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) {
      throw new Error('Unexpected end of expression.');
    }

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      const next = peek();
      if (next && next.type === 'lparen') {
        const fn = FUNCTIONS[tok.name];
        if (!fn) {
          throw new Error(`Unknown function "${tok.name}".`);
        }
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type === 'rparen') {
          throw new Error(`Function "${tok.name}" requires an argument.`);
        }
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
        if (peek()?.type !== 'rparen') {
          throw new Error(`Missing closing parenthesis for "${tok.name}".`);
        }
        consume(); // ')'
        if (tok.name === 'log') {
          if (args.length < 1 || args.length > 2) {
            throw new Error('log expects 1 or 2 arguments.');
          }
        } else if (args.length !== 1) {
          throw new Error(`Function "${tok.name}" expects 1 argument.`);
        }
        return fn(args);
      }

      if (Object.prototype.hasOwnProperty.call(CONSTANTS, tok.name)) {
        return CONSTANTS[tok.name];
      }

      if (Object.prototype.hasOwnProperty.call(FUNCTIONS, tok.name)) {
        throw new Error(`Use parentheses with "${tok.name}(...)".`);
      }

      throw new Error(`Unknown identifier "${tok.name}".`);
    }

    if (tok.type === 'lparen') {
      consume();
      if (peek()?.type === 'rparen') {
        throw new Error('Empty parentheses.');
      }
      const val = parseExpression();
      if (peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return val;
    }

    throw new Error('Invalid numeric expression.');
  }

  try {
    const value = parseExpression();
    if (pos < tokens.length) {
      return { ok: false, error: 'Unexpected trailing syntax in expression.' };
    }
    if (!Number.isFinite(value)) {
      return { ok: false, error: 'Expression evaluates to an undefined or infinite value.' };
    }
    // Normalize -0 to 0
    const normalizedValue = Object.is(value, -0) ? 0 : value;
    const isExpression = !PLAIN_NUMBER_RE.test(normalized);
    return { ok: true, value: normalizedValue, isExpression };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Invalid numeric expression.' };
  }
}

const FLOAT_EPS = 1e-9;

/**
 * Checks whether a parsed numeric value satisfies a NumericSpecLike (value + absolute/percent tolerance,
 * or inclusive [min, max] range).
 */
export function evaluateNumericMatch(actual: number, spec: NumericSpecLike | undefined | null): boolean {
  if (!spec || !Number.isFinite(actual)) {
    return false;
  }

  if (typeof spec.min === 'number' && typeof spec.max === 'number') {
    const eps = Math.max(FLOAT_EPS, Math.max(Math.abs(spec.min), Math.abs(spec.max)) * 1e-12);
    return actual >= spec.min - eps && actual <= spec.max + eps;
  }

  if (typeof spec.value === 'number') {
    const target = spec.value;
    const rawTol = typeof spec.tolerance === 'number' && spec.tolerance >= 0 ? spec.tolerance : 0;
    const tolType = (spec.tolerance_type || 'absolute').toLowerCase();
    const allowedDiff = tolType === 'percent' ? Math.abs(target) * (rawTol / 100) : rawTol;
    const eps = Math.max(FLOAT_EPS, Math.abs(target) * 1e-12);
    return Math.abs(actual - target) <= allowedDiff + eps;
  }

  return false;
}

/**
 * Formats a finite number cleanly for UI display (avoids floating-point noise like 0.30000000000000004).
 */
export function formatNumericValue(n: number, maxSigFigs = 8): string {
  if (!Number.isFinite(n)) return String(n);
  const clean = Object.is(n, -0) ? 0 : n;
  if (clean === 0) return '0';
  const abs = Math.abs(clean);
  if (abs >= 1e-4 && abs < 1e9) {
    return String(Number(clean.toPrecision(maxSigFigs)));
  }
  return clean.toExponential(Math.max(1, Math.min(6, maxSigFigs - 1))).replace(/\.?0+e/, 'e');
}

export interface FormattedExpectedNumeric {
  primary: string;
  primaryIsMarkdown: boolean;
  toleranceNote: string;
  unit: string;
}

/**
 * Builds a clean display representation of a numeric spec for answer reveals and previews.
 */
export function formatExpectedNumericSpec(spec: NumericSpecLike | undefined | null): FormattedExpectedNumeric {
  if (!spec) {
    return { primary: '(unset)', primaryIsMarkdown: false, toleranceNote: '', unit: '' };
  }

  const unit = (spec.unit || '').trim();
  const display = (spec.display_answer || '').trim();
  const isRange = typeof spec.min === 'number' && typeof spec.max === 'number';

  let toleranceNote = '';
  if (isRange) {
    toleranceNote = `[${formatNumericValue(spec.min!)}, ${formatNumericValue(spec.max!)}]`;
  } else if (typeof spec.tolerance === 'number' && spec.tolerance > 0) {
    const isPercent = (spec.tolerance_type || '').toLowerCase() === 'percent';
    toleranceNote = isPercent
      ? `±${formatNumericValue(spec.tolerance)}%`
      : `±${formatNumericValue(spec.tolerance)}`;
  }

  if (display) {
    return {
      primary: display,
      primaryIsMarkdown: true,
      toleranceNote,
      unit
    };
  }

  if (isRange) {
    return {
      primary: `${formatNumericValue(spec.min!)} to ${formatNumericValue(spec.max!)}`,
      primaryIsMarkdown: false,
      toleranceNote: '',
      unit
    };
  }

  if (typeof spec.value === 'number') {
    return {
      primary: formatNumericValue(spec.value),
      primaryIsMarkdown: false,
      toleranceNote,
      unit
    };
  }

  return { primary: '(unset)', primaryIsMarkdown: false, toleranceNote: '', unit };
}
