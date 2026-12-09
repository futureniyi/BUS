// Only these fixed codes may appear in diagnostics. Never log an exception's
// message or model output: either could contain private conversation content.
export const VALIDATION_RULES = {
  'Invalid model output': 'OUTPUT_FIELDS', 'Invalid action': 'ACTION',
  'Invalid text': 'TEXT_LENGTH', 'Invalid signals': 'SIGNALS',
  'Invalid intent': 'INTENT', 'Invalid evidence': 'EVIDENCE_LENGTH',
  'Invalid agreement': 'AGREEMENT_FIELDS', 'Invalid agreement evidence': 'AGREEMENT_LENGTH',
  'Ungrounded intent': 'INTENT_SOURCE', 'Incomplete agreement': 'AGREEMENT_INCOMPLETE',
  'Contradicted agreement': 'AGREEMENT_CONTRADICTED', 'Ungrounded agreement': 'AGREEMENT_SOURCE',
  'Stale agreement': 'AGREEMENT_STALE', 'Ungrounded plan': 'PLAN_SOURCE',
  'Conversation complete': 'ALREADY_COMPLETE', 'Invalid state': 'STATE',
  'Invalid turn': 'TURN', 'Turn after completion': 'TURN_AFTER_COMPLETION',
  'Invalid climate': 'CLIMATE', 'Quiz action mismatch': 'QUIZ_ACTION',
} as const;
export class ValidationFailure extends Error {
  readonly code: typeof VALIDATION_RULES[keyof typeof VALIDATION_RULES];
  constructor(rule: keyof typeof VALIDATION_RULES) {
    super(rule);
    this.code = VALIDATION_RULES[rule];
  }
}
export function validationCode(error: unknown) {
  return error instanceof ValidationFailure ? error.code : 'UNKNOWN';
}
