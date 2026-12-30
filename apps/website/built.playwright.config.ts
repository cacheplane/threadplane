import { createPrebuiltWebsitePlaywrightConfig } from './playwright.config';

// The no-JS and chunk assertions require the production-rendered response.
process.env['WEBSITE_E2E_MODE'] = 'production';
export default createPrebuiltWebsitePlaywrightConfig('built');
