import type { ICategoryAttribute } from '@/models/CategoryAttribute';

export interface AttributeValidationResult {
  valid: boolean;
  sanitized: Record<string, unknown>;
  variantSignature: string;
  errors: string[];
}

const SAFE_KEY_REGEX = /^[a-z][a-z0-9_]{1,48}$/;

export function isSafeAttributeKey(key: string): boolean {
  return SAFE_KEY_REGEX.test(key);
}

/**
 * Validates product attribute values strictly against active CategoryAttribute definitions.
 * Prevents operator injection ($...), enforces types, ranges, allowed values, and units,
 * and computes a deterministic variantSignature from variantDefining attributes.
 */
export function validateProductAttributes(
  definitions: ICategoryAttribute[],
  rawInput: unknown,
  opts: { allowMissingRequired?: boolean } = {}
): AttributeValidationResult {
  const errors: string[] = [];
  const sanitized: Record<string, unknown> = {};

  if (rawInput !== undefined && rawInput !== null && (typeof rawInput !== 'object' || Array.isArray(rawInput))) {
    return { valid: false, sanitized: {}, variantSignature: '', errors: ['attributes must be a key-value object'] };
  }

  const input = (rawInput || {}) as Record<string, unknown>;
  const entries = Object.entries(input);
  if (entries.length > 35) {
    return { valid: false, sanitized: {}, variantSignature: '', errors: ['Too many attributes (max 35)'] };
  }

  // Block MongoDB operator injection in keys or nested objects
  for (const [k, v] of entries) {
    if (k.startsWith('$') || k.includes('.')) {
      errors.push(`Invalid attribute key "${k}"`);
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const nk of Object.keys(v as Record<string, unknown>)) {
        if (nk.startsWith('$')) {
          errors.push(`Invalid nested operator in "${k}"`);
        }
      }
    }
  }
  if (errors.length > 0) {
    return { valid: false, sanitized: {}, variantSignature: '', errors };
  }

  const activeDefs = definitions.filter((d) => d.isActive);
  const defMap = new Map<string, ICategoryAttribute>();
  for (const d of activeDefs) defMap.set(d.attributeKey, d);

  for (const def of activeDefs) {
    let val = input[def.attributeKey];
    if ((val === undefined || val === null || val === '') && def.defaultValue !== undefined) {
      val = def.defaultValue;
    }

    if (val === undefined || val === null || val === '') {
      if (def.required && !opts.allowMissingRequired) {
        errors.push(`Missing required attribute: ${def.labelEn} (${def.attributeKey})`);
      }
      continue;
    }

    switch (def.dataType) {
      case 'short_text': {
        if (typeof val !== 'string') {
          errors.push(`${def.labelEn} must be text`);
          break;
        }
        const t = val.trim();
        if (t.length > 160) {
          errors.push(`${def.labelEn} exceeds 160 characters`);
          break;
        }
        if (t) sanitized[def.attributeKey] = t;
        break;
      }
      case 'long_text': {
        if (typeof val !== 'string') {
          errors.push(`${def.labelEn} must be text`);
          break;
        }
        const t = val.trim();
        if (t.length > 2000) {
          errors.push(`${def.labelEn} exceeds 2000 characters`);
          break;
        }
        if (t) sanitized[def.attributeKey] = t;
        break;
      }
      case 'integer': {
        const num = typeof val === 'number' ? val : Number(val);
        if (!Number.isInteger(num)) {
          errors.push(`${def.labelEn} must be an integer`);
          break;
        }
        if (def.minValue !== undefined && num < def.minValue) {
          errors.push(`${def.labelEn} must be >= ${def.minValue}`);
          break;
        }
        if (def.maxValue !== undefined && num > def.maxValue) {
          errors.push(`${def.labelEn} must be <= ${def.maxValue}`);
          break;
        }
        sanitized[def.attributeKey] = num;
        break;
      }
      case 'decimal': {
        const num = typeof val === 'number' ? val : Number(val);
        if (!Number.isFinite(num)) {
          errors.push(`${def.labelEn} must be a valid number`);
          break;
        }
        if (def.minValue !== undefined && num < def.minValue) {
          errors.push(`${def.labelEn} must be >= ${def.minValue}`);
          break;
        }
        if (def.maxValue !== undefined && num > def.maxValue) {
          errors.push(`${def.labelEn} must be <= ${def.maxValue}`);
          break;
        }
        sanitized[def.attributeKey] = num;
        break;
      }
      case 'boolean': {
        if (typeof val === 'boolean') {
          sanitized[def.attributeKey] = val;
        } else if (val === 'true' || val === 'false') {
          sanitized[def.attributeKey] = val === 'true';
        } else {
          errors.push(`${def.labelEn} must be true or false`);
        }
        break;
      }
      case 'single_select': {
        if (typeof val !== 'string') {
          errors.push(`${def.labelEn} must be a single option`);
          break;
        }
        const trimmed = val.trim();
        if (def.allowedValues.length > 0 && !def.allowedValues.includes(trimmed)) {
          errors.push(`${def.labelEn} has invalid selection "${trimmed}"`);
          break;
        }
        sanitized[def.attributeKey] = trimmed;
        break;
      }
      case 'multi_select': {
        const arr = Array.isArray(val)
          ? val.map((x) => String(x).trim()).filter(Boolean)
          : typeof val === 'string'
          ? val.split(',').map((x) => x.trim()).filter(Boolean)
          : null;
        if (!arr) {
          errors.push(`${def.labelEn} must be a list of options`);
          break;
        }
        if (def.allowedValues.length > 0) {
          const invalidOpt = arr.find((o) => !def.allowedValues.includes(o));
          if (invalidOpt) {
            errors.push(`${def.labelEn} has invalid option "${invalidOpt}"`);
            break;
          }
        }
        sanitized[def.attributeKey] = Array.from(new Set(arr));
        break;
      }
      case 'measurement': {
        let mVal: number;
        let mUnit = '';
        if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
          const obj = val as Record<string, unknown>;
          mVal = Number(obj.value);
          mUnit = typeof obj.unit === 'string' ? obj.unit.trim() : '';
        } else {
          errors.push(`${def.labelEn} must include { value, unit }`);
          break;
        }
        if (!Number.isFinite(mVal) || mVal < 0) {
          errors.push(`${def.labelEn} measurement value must be non-negative`);
          break;
        }
        if (def.applicableUnits.length > 0 && !def.applicableUnits.includes(mUnit)) {
          errors.push(`${def.labelEn} unit "${mUnit}" is not allowed (${def.applicableUnits.join(', ')})`);
          break;
        }
        sanitized[def.attributeKey] = { value: mVal, unit: mUnit };
        break;
      }
      case 'date': {
        if (typeof val !== 'string' || Number.isNaN(Date.parse(val))) {
          errors.push(`${def.labelEn} must be a valid ISO date`);
          break;
        }
        sanitized[def.attributeKey] = val.trim();
        break;
      }
    }
  }

  // Preserve inactive historical attributes already present without rejecting
  for (const [k, v] of entries) {
    if (!defMap.has(k) && isSafeAttributeKey(k)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        sanitized[k] = v;
      }
    }
  }

  const variantParts = activeDefs
    .filter((d) => d.variantDefining && sanitized[d.attributeKey] !== undefined)
    .sort((a, b) => a.attributeKey.localeCompare(b.attributeKey))
    .map((d) => `${d.attributeKey}=${JSON.stringify(sanitized[d.attributeKey])}`);

  return {
    valid: errors.length === 0,
    sanitized,
    variantSignature: variantParts.join('|'),
    errors,
  };
}
