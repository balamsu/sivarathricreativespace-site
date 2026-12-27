/** Forgot the admin password? Stop the app, run `npm run reset-admin`, start it and create a new one. */
const path = require('path');

process.chdir(path.join(__dirname, '..'));
require('../lib/db').deleteAdmin();
console.log('Admin login removed. Start the app and open it to create a new password.');
