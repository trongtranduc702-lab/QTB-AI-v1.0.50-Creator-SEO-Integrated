require('../server/services/env-loader').loadEnv();
require('../server/services/email-delivery').drain(50).then(x=>{console.log(JSON.stringify(x,null,2));process.exit(x.failed?1:0)}).catch(e=>{console.error(e);process.exit(1)});
