'use strict';

class DomainError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = 'DomainError';
    this.status = status;
    if (details !== null) this.details = details;
  }
}

function criarErro(status, message, details = null) {
  return new DomainError(status, message, details);
}

module.exports = {
  DomainError,
  criarErro,
};
