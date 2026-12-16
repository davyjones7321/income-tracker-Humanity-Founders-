import { createApp } from './app.js';
import { DB_PATH, openDatabase } from './db/database.js';

const port = Number(process.env.PORT) || 3001;

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production');
}

await openDatabase();

createApp().listen(port, () => {
  console.log(`Nemo API listening on http://localhost:${port}`);
  console.log(`SQLite database: ${DB_PATH}`);
});
