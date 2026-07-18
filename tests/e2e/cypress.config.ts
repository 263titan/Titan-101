import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    specPattern: 'src/specs/**/*.cy.ts',
    supportFile: 'src/support/commands.ts',
    baseUrl: 'http://localhost:3000',
    viewportWidth: 1280,
    viewportHeight: 800,
    video: true,
    screenshotsFolder: 'results/screenshots',
    videosFolder: 'results/videos',
  },
});
