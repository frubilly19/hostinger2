import worker from '../dist/server/index.js';
import {createApplicationServer} from '../server/hostinger-http.mjs';
const portFlag = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (portFlag >= 0 ? process.argv[portFlag + 1] : undefined) || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const server = createApplicationServer(worker);
server.on('error', error => {console.error('HTTP server failed:', error.code); process.exit(1);});
server.listen(port, '0.0.0.0', () => console.log(`Adspilot Hostinger HTTPS-storage edition listening on port ${port}`));
