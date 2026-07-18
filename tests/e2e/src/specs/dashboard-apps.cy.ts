// Titan Launcher — Dashboard app hub E2E tests
describe('Dashboard — App Hub', () => {
  beforeEach(() => { cy.loginDev(); });

  it('shows all Titan apps in the grid', () => {
    cy.contains('PlotSync').should('be.visible');
    cy.contains('PrintSync').should('be.visible');
    cy.contains('FontSync').should('be.visible');
    cy.contains('CloudSync').should('be.visible');
  });

  it('shows Phase badge on coming-soon apps', () => {
    cy.contains('Phase 2').should('exist');
    cy.contains('Phase 3').should('exist');
  });

  it('shows notification when clicking a coming-soon app', () => {
    cy.contains('PlotSync').click();
    cy.contains('coming in Phase 2').should('be.visible');
  });

  it('sign-out button logs the user out', () => {
    cy.contains('Sign out').click();
    cy.contains('Sign in to continue').should('be.visible');
  });
});
