import type { ComputeEngine, Expression } from '@cortex-js/compute-engine';

export interface MathSpecLike {
  answer?: string;
  answers?: string[];
  grading_mode?: string;
  variables?: string[];
}

export type MathGradeResult =
  | { ok: true; isCorrect: boolean }
  | { ok: false; empty?: boolean; error: string };

export type LatexNumericEvalResult =
  | { ok: true; value: number }
  | { ok: false; empty?: boolean; error: string };

let ceInstance: ComputeEngine | null = null;
let cePromise: Promise<ComputeEngine> | null = null;

/**
 * Lazily loads and caches the CortexJS Compute Engine singleton so app startup stays fast.
 */
export async function getComputeEngine(): Promise<ComputeEngine> {
  if (ceInstance) return ceInstance;
  if (!cePromise) {
    cePromise = import('@cortex-js/compute-engine').then(({ ComputeEngine: CE }) => {
      ceInstance = new CE();
      return ceInstance;
    });
  }
  return cePromise;
}

/**
 * Triggers background loading of Compute Engine without throwing on failure.
 */
export function preloadComputeEngine(): void {
  void getComputeEngine().catch(() => {
    // Will surface if/when grading runs
  });
}

/**
 * Strips optional outer LaTeX math delimiters ($...$, $$...$$, \(...\), \[...\]).
 */
export function stripMathDelimiters(raw: string): string {
  let s = (raw || '').trim();
  if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) {
    s = s.slice(1, -1).trim();
  } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  }
  return s;
}

/**
 * Collects all non-empty expected LaTeX answers from a MathSpecLike.
 */
export function getExpectedMathAnswers(spec?: MathSpecLike | null): string[] {
  if (!spec) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  const add = (raw?: string) => {
    const cleaned = stripMathDelimiters(raw || '');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      results.push(cleaned);
    }
  };
  add(spec.answer);
  if (Array.isArray(spec.answers)) {
    for (const a of spec.answers) {
      add(a);
    }
  }
  return results;
}

function validateParsedExpr(raw: string, expr: Expression): string | null {
  if (raw.includes('\\placeholder')) {
    return 'Fill in all empty placeholder boxes in your expression.';
  }
  if (!expr.isValid || (expr.errors && expr.errors.length > 0)) {
    return 'Invalid or incomplete math expression.';
  }
  if (expr.json === 'Nothing') {
    return 'Enter a mathematical expression.';
  }
  return null;
}

interface ComplexPoint {
  re: number;
  im: number;
}

function exprHasImaginaryUnit(expr: Expression): boolean {
  try {
    return JSON.stringify(expr.json).includes('"ImaginaryUnit"');
  } catch {
    return false;
  }
}

function extractNumericPoint(expr: Expression, allowComplex = false): ComplexPoint | null {
  try {
    const num = expr.N();
    if (!num.isValid || num.isNaN || num.isInfinity) {
      return null;
    }
    const rawVal = num.valueOf();
    if (typeof rawVal === 'number') {
      if (!Number.isFinite(rawVal)) return null;
      return { re: rawVal, im: 0 };
    }
    const re = typeof (num as any).re === 'number' ? (num as any).re : NaN;
    const im = typeof (num as any).im === 'number' ? (num as any).im : 0;
    if (!Number.isFinite(re) || !Number.isFinite(im)) {
      return null;
    }
    if (!allowComplex && Math.abs(im) > 1e-9) {
      return null;
    }
    return { re, im };
  } catch {
    return null;
  }
}

function pointsClose(a: ComplexPoint, b: ComplexPoint, relTol = 1e-6, absTol = 1e-6): boolean {
  const dr = a.re - b.re;
  const di = a.im - b.im;
  const dist = Math.hypot(dr, di);
  const scale = Math.max(1, Math.hypot(a.re, a.im), Math.hypot(b.re, b.im));
  return dist <= Math.max(absTol, relTol * scale);
}

// Deterministic, irrational-like test coordinates (mostly positive so ln/sqrt domains succeed)
const SAMPLE_COORDS = [0.731, 1.379, 2.193, 3.417, 0.427, 4.131, -0.837, -1.673, 1.853, 2.719];

function checkEquivalentBySampling(
  userExpr: Expression,
  expectedExpr: Expression,
  variables: string[]
): boolean {
  const allowComplex = exprHasImaginaryUnit(userExpr) || exprHasImaginaryUnit(expectedExpr);

  // Constant expression with no free variables
  if (variables.length === 0) {
    const uPt = extractNumericPoint(userExpr, allowComplex);
    const ePt = extractNumericPoint(expectedExpr, allowComplex);
    if (!uPt || !ePt) return false;
    return pointsClose(uPt, ePt, 1e-7, 1e-8);
  }

  let validMatches = 0;
  for (let trial = 0; trial < SAMPLE_COORDS.length; trial++) {
    const subs: Record<string, number> = {};
    for (let vIdx = 0; vIdx < variables.length; vIdx++) {
      // Distinct offset per variable to avoid accidental symmetry collisions (e.g. x - y vs y - x)
      const base = SAMPLE_COORDS[(trial + vIdx * 3) % SAMPLE_COORDS.length];
      subs[variables[vIdx]] = base + vIdx * 0.113;
    }

    let uPt: ComplexPoint | null = null;
    let ePt: ComplexPoint | null = null;
    try {
      uPt = extractNumericPoint(userExpr.subs(subs), allowComplex);
      ePt = extractNumericPoint(expectedExpr.subs(subs), allowComplex);
    } catch {
      continue;
    }

    if (!uPt || !ePt) {
      // Domain restriction at this sample point (e.g. negative input to ln/sqrt); try next point
      continue;
    }
    if (!pointsClose(uPt, ePt)) {
      return false;
    }
    validMatches++;
  }

  return validMatches >= 3;
}

function areExpressionsEquivalent(
  ce: ComputeEngine,
  userExpr: Expression,
  expectedExpr: Expression,
  extraVars: string[]
): boolean {
  // 1. Fast direct checks
  if (userExpr.isSame(expectedExpr)) return true;
  if (userExpr.isEqual(expectedExpr) === true) return true;

  // 2. Equation handling: Equal(L1, R1) vs Equal(L2, R2)
  if (userExpr.operator === 'Equal' && expectedExpr.operator === 'Equal') {
    const uOps: readonly Expression[] | undefined = 'ops' in userExpr ? (userExpr as { ops?: readonly Expression[] }).ops : undefined;
    const eOps: readonly Expression[] | undefined = 'ops' in expectedExpr ? (expectedExpr as { ops?: readonly Expression[] }).ops : undefined;
    if (uOps && eOps && uOps.length === 2 && eOps.length === 2) {
      const uDiff = ce.box(['Subtract', uOps[0], uOps[1]]);
      const eDiff = ce.box(['Subtract', eOps[0], eOps[1]]);
      if (
        areExpressionsEquivalent(ce, uDiff, eDiff, extraVars) ||
        areExpressionsEquivalent(ce, uDiff, ce.box(['Negate', eDiff]), extraVars)
      ) {
        return true;
      }
      // Also allow non-zero scalar multiples of an equation (e.g. 2y = 4x + 2 vs y = 2x + 1)
      const vars = Array.from(new Set([...(uDiff.unknowns || []), ...(eDiff.unknowns || []), ...extraVars]));
      if (vars.length > 0) {
        let ratio: ComplexPoint | null = null;
        let matches = 0;
        let mismatch = false;
        for (let trial = 0; trial < SAMPLE_COORDS.length; trial++) {
          const subs: Record<string, number> = {};
          for (let vIdx = 0; vIdx < vars.length; vIdx++) {
            subs[vars[vIdx]] = SAMPLE_COORDS[(trial + vIdx * 3) % SAMPLE_COORDS.length] + vIdx * 0.113;
          }
          const uPt = extractNumericPoint(uDiff.subs(subs));
          const ePt = extractNumericPoint(eDiff.subs(subs));
          if (!uPt || !ePt) continue;
          const eMag = Math.hypot(ePt.re, ePt.im);
          const uMag = Math.hypot(uPt.re, uPt.im);
          if (eMag < 1e-8 && uMag < 1e-8) continue;
          if (eMag < 1e-8 || uMag < 1e-8) {
            mismatch = true;
            break;
          }
          const denom = ePt.re * ePt.re + ePt.im * ePt.im;
          const cur: ComplexPoint = {
            re: (uPt.re * ePt.re + uPt.im * ePt.im) / denom,
            im: (uPt.im * ePt.re - uPt.re * ePt.im) / denom
          };
          if (!ratio) {
            ratio = cur;
            matches++;
          } else if (pointsClose(ratio, cur, 1e-5, 1e-5)) {
            matches++;
          } else {
            mismatch = true;
            break;
          }
        }
        if (!mismatch && matches >= 3) {
          return true;
        }
      }
      return false;
    }
  }

  // Reject comparing an equation to a non-equation
  if (userExpr.operator === 'Equal' || expectedExpr.operator === 'Equal') {
    return false;
  }

  // 3. Symbolic simplification + expansion of (user - expected)
  try {
    const diff = ce.box(['Subtract', userExpr, expectedExpr]).simplify();
    if (diff.isEqual(0) === true || diff.isSame(0)) {
      return true;
    }
    const expanded = ce.box(['Expand', diff]).simplify();
    if (expanded.isEqual(0) === true || expanded.isSame(0)) {
      return true;
    }
  } catch {
    // Fall through to numerical sampling
  }

  // 4. Randomized numerical point-sampling fallback
  const vars = Array.from(
    new Set([...(userExpr.unknowns || []), ...(expectedExpr.unknowns || []), ...extraVars])
  );
  return checkEquivalentBySampling(userExpr, expectedExpr, vars);
}

/**
 * Grades a learner's LaTeX math expression against a MathSpecLike using Compute Engine.
 * Supports `equivalent` (default: algebraic equivalence + numerical sampling fallback)
 * and `exact` (structural canonical match for factoring/simplification items).
 */
export async function gradeMathExpression(
  rawUserLatex: string,
  spec?: MathSpecLike | null
): Promise<MathGradeResult> {
  const cleanedUser = stripMathDelimiters(rawUserLatex);
  if (!cleanedUser) {
    return { ok: false, empty: true, error: 'Enter a mathematical expression.' };
  }

  const expectedList = getExpectedMathAnswers(spec);
  if (expectedList.length === 0) {
    return { ok: true, isCorrect: false };
  }

  const ce = await getComputeEngine();
  const userExpr = ce.parse(cleanedUser);
  const validationErr = validateParsedExpr(cleanedUser, userExpr);
  if (validationErr) {
    return { ok: false, error: validationErr };
  }

  const mode = (spec?.grading_mode || 'equivalent').toLowerCase();
  const extraVars = Array.isArray(spec?.variables) ? spec!.variables.filter(Boolean) : [];

  for (const expectedLatex of expectedList) {
    const expectedExpr = ce.parse(expectedLatex);
    if (!expectedExpr.isValid) continue;

    if (mode === 'exact') {
      if (userExpr.isSame(expectedExpr)) {
        return { ok: true, isCorrect: true };
      }
    } else {
      if (areExpressionsEquivalent(ce, userExpr, expectedExpr, extraVars)) {
        return { ok: true, isCorrect: true };
      }
    }
  }

  return { ok: true, isCorrect: false };
}

/**
 * Evaluates a LaTeX math string (e.g. from MathLive toggled onto a numerical input)
 * into a finite real number using Compute Engine.
 */
export async function evaluateLatexToNumber(rawLatex: string): Promise<LatexNumericEvalResult> {
  const cleaned = stripMathDelimiters(rawLatex);
  if (!cleaned) {
    return { ok: false, empty: true, error: 'Enter a numeric value or expression.' };
  }
  if (cleaned.includes('\\placeholder')) {
    return { ok: false, error: 'Fill in all empty placeholder boxes in your expression.' };
  }

  const ce = await getComputeEngine();
  const expr = ce.parse(cleaned);
  const validationErr = validateParsedExpr(cleaned, expr);
  if (validationErr) {
    return { ok: false, error: validationErr };
  }

  if (expr.unknowns && expr.unknowns.length > 0) {
    return { ok: false, error: `Unexpected variable "${expr.unknowns[0]}" in numeric answer.` };
  }

  const pt = extractNumericPoint(expr);
  if (!pt) {
    return { ok: false, error: 'Expression does not evaluate to a finite number.' };
  }
  if (Math.abs(pt.im) > 1e-9) {
    return { ok: false, error: 'Expression evaluates to a complex number; a real number is required.' };
  }

  const normalized = Object.is(pt.re, -0) ? 0 : pt.re;
  return { ok: true, value: normalized };
}
