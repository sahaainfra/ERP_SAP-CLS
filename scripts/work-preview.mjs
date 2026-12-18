import { createWorkPreview } from './work-preview-app.mjs';

const { app } = await createWorkPreview();
app.listen(3000, '0.0.0.0', () => console.log('SiteDesk ready'));
