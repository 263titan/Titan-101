// Titan Launcher — Authentication E2E tests
describe('Launcher Authentication', () => {
  it('shows login screen when not authenticated', () => {
    cy.visit('/');
    cy.contains('Sign in to continue').should('be.visible');
    cy.contains('Titan Production Suite').should('be.visible');
  });

  it('login button opens browser', () => {
    cy.visit('/');
    // In headless test: stub the openExternal call
    cy.window().then(win => {
      cy.stub(win.titan?.system ?? {}, 'openExternal').as('openExternal').resolves({ success: true });
    });
    cy.contains('Sign in with Titan Account').click();
    cy.contains('Waiting for browser sign-in').should('be.visible');
  });

  it('shows dashboard after successful auth callback', () => {
    cy.visit('/');
    cy.window().then(win => {
      // Simulate auth success from main process
      win.dispatchEvent(new CustomEvent('titan:auth:callback-success', { detail: { expiresAt: '2099-01-01T00:00:00Z' } }));
    });
    cy.contains('Titan Apps', { timeout: 5000 }).should('be.visible');
  });
});
