export class BillingError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'BillingError';
    this.code = code;
  }
}

export function crash(point) {
  const error = new BillingError('crash', point);
  error.point = point;
  return error;
}
