/** A row was not found for this owner, or it belongs to another owner, so nothing was written. */
export class NotFoundError extends Error {
  constructor() {
    super('row not found for this owner')
    this.name = 'NotFoundError'
  }
}
