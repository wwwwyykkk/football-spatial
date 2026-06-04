const localtunnel = require('localtunnel');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const URL_FILE = path.join(__dirname, 'tunnel_url.txt');

async function startTunnel() {
  try {
    const tunnel = await localtunnel({ port: PORT, subdomain: 'football-spatial-api' });

    fs.writeFileSync(URL_FILE, tunnel.url);
    console.log(`Tunnel URL: ${tunnel.url}`);
    console.log(`URL saved to: ${URL_FILE}`);

    tunnel.on('close', () => {
      console.log('Tunnel closed, restarting in 5s...');
      setTimeout(startTunnel, 5000);
    });

    tunnel.on('error', (err) => {
      console.log('Tunnel error:', err.message);
      console.log('Restarting in 5s...');
      setTimeout(startTunnel, 5000);
    });
  } catch (err) {
    console.log('Failed to start tunnel:', err.message);
    console.log('Retrying in 5s...');
    setTimeout(startTunnel, 5000);
  }
}

startTunnel();
