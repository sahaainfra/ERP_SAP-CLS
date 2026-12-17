import { PASSWORD } from '../e2e/iam-fixture-password.js';
import { createApp } from '../src/server/app.js';
import { createUserStore } from '../src/server/modules/iam/users.js';
import { loadConfig } from '../src/server/platform/config/index.js';
import { identityOf } from '../src/server/platform/identity/index.js';
import { migrateUp, openDatabase } from '../src/server/platform/db/index.js';
import '../src/server/modules/registry.js';
import { createDesk, members } from './work-fixture.mjs';

// The preview CLI and its browser checks use the same isolated IAM database.
export async function createWorkPreview() {
  const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'iam', DATABASE_PATH: ':memory:', PORT: '3000' });
  const db = openDatabase(':memory:');
  migrateUp(db);
  const users = createUserStore({ db, identity: identityOf(db) });
  for (const [username, person] of Object.entries(members)) {
    await users.create({
      companyId: 1,
      username,
      displayName: person.name,
      email: username + '@example.com',
      roles: [person.role],
      password: PASSWORD,
    });
  }
  db.exec(`INSERT INTO ui_navigation_entries (code,parent_code,kind,placement,label,label_hi,route,icon,permission_key,feature_flag,sort_order,keywords,mobile_visible,onboarding,tile,created_by,source_type)
VALUES ('agentic','g-mywork','page','sidebar','Agentic Work Management','कार्य प्रबंधन','/agentic','erp.group.home','self','ff.ui.p0307',6,'SiteDesk',1,'none',1,'preview','seed')`);
  const app = createApp({ config: { ...config, workDesk: createDesk(db) }, db });
  return { app, db };
}
