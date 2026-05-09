import axios from 'axios';
import fs from 'fs';

const envFile = fs.readFileSync('.env.local', 'utf8');
const apiKey = envFile.split('VITE_MORALIS_API_KEY=')[1].trim();

async function test() {
  try {
    const res = await axios.get(`https://deep-index.moralis.io/api/v2.2/wallets/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045/tokens`, {
      headers: {
        'X-API-Key': apiKey
      },
      params: { chain: 'eth' }
    });
    console.log("Data type:", Array.isArray(res.data) ? 'Array' : 'Object');
    console.log("Keys in data:", Object.keys(res.data));
  } catch(e) {
    console.error("Error:", e.response ? e.response.data : e.message);
  }
}
test();
