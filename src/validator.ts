export interface ValidationResult {
  valid: boolean;
  error?: string;
}

const FORBIDDEN = [
  'require(',
  'import(',
  'import ',
  'fs.',
  'process.',
  'child_process',
  'eval(',
  'Function(',
  'XMLHttpRequest',
  'fetch(',
  '__proto__',
  'constructor[',
];

export function validateCode(code: string): ValidationResult {
  if (!code || code.trim().length === 0) {
    return { valid: false, error: 'Empty pattern' };
  }

  for (const forbidden of FORBIDDEN) {
    if (code.includes(forbidden)) {
      return { valid: false, error: `Forbidden construct: ${forbidden}` };
    }
  }

  // Basic syntax check: try parsing as a function body
  try {
    new Function(code);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return { valid: false, error: `Syntax error: ${message}` };
  }

  return { valid: true };
}
