'use strict';

const path = require('path');

const HOST = '127.0.0.1';
const PORT = 817;
const WS_PATH = '/api/database/v1';
// The key file lives in the project root, next to portMasterClient.js.
const KEY_FILE = path.join(__dirname, '..', 'portMasterClient.key');

module.exports = {
  HOST,
  PORT,
  WS_PATH,
  KEY_FILE
};
