const assert=require('assert');
const sessions=require('../server/routes/admin-sessions');
sessions.clear(); sessions.add('a',{role:'admin',username:'root',permissions:['*']}); sessions.add('s',{role:'support',username:'help',permissions:['users.read']});
assert.equal(sessions.get('a').role,'admin'); assert.equal(sessions.get('s').role,'support'); assert.equal(sessions.has('missing'),false); console.log('v2.39 RBAC session metadata: OK');
