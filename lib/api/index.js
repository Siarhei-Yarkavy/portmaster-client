'use strict';

const { portapiQuery, portapiDelete, portapiUpdate } = require('./portapi');
const { netquery } = require('./netquery');

// Portmaster access bound to one key and timeout. Commands depend only on this
// object, so tests can pass a fake.
function createApi(token, timeout) {
  return {
    query: (query) => portapiQuery(query, token, timeout),
    update: (key, data) => portapiUpdate(key, data, token, timeout),
    remove: (key) => portapiDelete(key, token, timeout),
    netquery: (payload) => netquery(payload, token, timeout)
  };
}

module.exports = {
  createApi
};
