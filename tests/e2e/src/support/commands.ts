/// <reference types="cypress" />
// Custom Cypress commands for Titan test suite

declare global {
  namespace Cypress {
    interface Chainable {
      loginDev(): Chainable<void>;
      submitJob(fixture: string): Chainable<string>;
    }
  }
}

Cypress.Commands.add('loginDev', () => {
  // Bypass OAuth2 in tests by injecting a dev token directly
  cy.window().then(win => {
    win.localStorage.setItem('titan-dev-token', 'dev-test-token');
  });
  cy.visit('/');
});

Cypress.Commands.add('submitJob', (fixture: string) => {
  cy.fixture(fixture).then((file: Blob) => {
    cy.get('[data-cy=job-dropzone]').attachFile({ fileContent: file, fileName: fixture });
    return cy.get('[data-cy=job-id]').invoke('text');
  });
});

export {};
