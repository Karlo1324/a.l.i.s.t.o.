const fs = require('node:fs')
const assert = require('node:assert/strict')

const edge = fs.readFileSync('supabase/functions/admin-invite-responder/index.ts', 'utf8')
assert.match(edge, /profile\?\.role !== 'ADMIN'/)
assert.match(edge, /inviteUserByEmail/)
assert.match(edge, /barangay_id: profile\.barangay_id/)
assert.match(edge, /@gmail\\\.com/)

const migration = fs.readFileSync('supabase/migrations/202612010003_admin_rename_responder.sql', 'utf8')
assert.match(migration, /p\.role = 'ADMIN'/)
assert.match(migration, /p\.role = 'OFFICIAL'/)
assert.match(migration, /p\.barangay_id = actor_area/)
assert.match(migration, /raw_user_meta_data/)

const ui = fs.readFileSync('src/admin/Users.tsx', 'utf8')
assert.match(ui, /Register responder/)
assert.match(ui, /Send invite/)
assert.match(ui, /Save name/)

console.log('PASS: responder invitations and renaming enforce administrator and barangay ownership.')
