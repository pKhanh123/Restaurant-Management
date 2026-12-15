const http = require('node:http');
const path = require('node:path');
const target = new URL(process.env.DATABASE_URL);
const port = Number(process.env.PORT);
const schema = port === 4018 ? '/crispy_bite_dot_ui_sync_manual_test'
  : port === 4019 ? '/crispy_bite_dot_ui_a_browser_test' : '';
if (!schema || target.protocol !== 'mysql:' || target.hostname !== '127.0.0.1' || target.pathname !== schema) {
  throw Error('Refusing non-demo target');
}
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function(...args) {
  if (args[0] === port && typeof args[1] === 'function') args.splice(1, 0, '127.0.0.1');
  return listen.apply(this, args);
};
const root = path.resolve(__dirname, '..');
const { server } = require(path.join(root, 'backend/dist/src/server.js'));
const existing = server.listeners('request');
server.removeAllListeners('request');
server.on('request', function(req, res) {
  if (req.method === 'GET' && req.url.split('?')[0] === '/local-preview') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end("<!doctype html><title>Crispy Bite · Bố cục A</title><script>localStorage.setItem('@crispy_bite_custom_server_host',location.origin);location.replace('/')</script><noscript>Bật JavaScript để xem bản local.</noscript>");
    return;
  }
  for (const handler of existing) handler.call(this, req, res);
});