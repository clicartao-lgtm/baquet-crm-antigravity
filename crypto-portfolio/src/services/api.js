import axios from 'axios';

const MORALIS_API_KEY = import.meta.env.VITE_MORALIS_API_KEY;

const moralisEvm = axios.create({
  baseURL: 'https://deep-index.moralis.io/api/v2.2',
  headers: {
    accept: 'application/json',
    'X-API-Key': MORALIS_API_KEY || ''
  }
});

const moralisSol = axios.create({
  baseURL: 'https://solana-gateway.moralis.io',
  headers: {
    accept: 'application/json',
    'X-API-Key': MORALIS_API_KEY || ''
  }
});

export function assertMoralisKey() {
  if (!MORALIS_API_KEY || !String(MORALIS_API_KEY).trim()) {
    throw new Error(
      'Chave da Moralis ausente. Crie o arquivo .env.local na raiz do projeto com: VITE_MORALIS_API_KEY=sua_chave'
    );
  }
}

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

function formatAmountStr(n) {
  if (n === null || n === undefined) return '0';
  const x = typeof n === 'string' ? parseFloat(n) : n;
  if (!Number.isFinite(x)) return String(n);
  if (x === 0) return '0';
  if (Math.abs(x) >= 1e9) return x.toExponential(4);
  if (Math.abs(x) >= 1) return x.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
  return x.toLocaleString('pt-BR', { maximumFractionDigits: 8 });
}

function axiosErrorMessage(err) {
  const d = err.response?.data;
  if (typeof d === 'string') return d;
  if (d?.message) return d.message;
  if (d?.error) return typeof d.error === 'string' ? d.error : JSON.stringify(d.error);
  return err.message || 'Erro de rede';
}

/** Agrupa posições pelo nome do protocolo (várias carteiras → uma linha). */
const aggregateProtocols = (allProtocols) => {
  const aggregatedMap = {};

  allProtocols.forEach((p) => {
    if (!aggregatedMap[p.name]) {
      aggregatedMap[p.name] = {
        name: p.name,
        type: p.type,
        valueUsd: 0,
        assets: {}
      };
    }

    aggregatedMap[p.name].valueUsd += p.valueUsd;

    (p.assets || []).forEach((asset) => {
      const sym = asset.symbol || '—';
      if (!aggregatedMap[p.name].assets[sym]) {
        aggregatedMap[p.name].assets[sym] = {
          symbol: sym,
          amount: 0,
          valueUsd: 0
        };
      }
      const amt = parseFloat(String(asset.amount).replace(/,/g, '')) || 0;
      aggregatedMap[p.name].assets[sym].amount += amt;
      aggregatedMap[p.name].assets[sym].valueUsd += num(asset.valueUsd);
    });
  });

  return Object.values(aggregatedMap)
    .map((p) => ({
      ...p,
      assets: Object.values(p.assets).map((a) => ({
        symbol: a.symbol,
        amount: formatAmountStr(a.amount),
        valueUsd: a.valueUsd
      }))
    }))
    .sort((a, b) => b.valueUsd - a.valueUsd);
};

function normalizeEvmTokensPayload(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.result)) return data.result;
  if (Array.isArray(data?.tokens)) return data.tokens;
  return [];
}

/** Carteira EVM: saldos com preço USD (sem mocks). */
export const fetchEthPortfolio = async (addresses) => {
  if (!addresses?.length) return { totalUsd: 0, protocols: [], error: null };
  assertMoralisKey();

  const allProtocols = [];
  const errors = [];

  await Promise.all(
    addresses.map(async (address) => {
      try {
        const { data } = await moralisEvm.get(`/wallets/${address}/tokens`, {
          params: { chain: 'eth' }
        });

        const tokensArray = normalizeEvmTokensPayload(data);
        const validTokens = tokensArray.filter(
          (t) => num(t.usd_value) > 0 && !t.possible_spam && !t.possibleSpam
        );

        if (validTokens.length === 0) return;

        const walletValue = validTokens.reduce((s, t) => s + num(t.usd_value), 0);

        allProtocols.push({
          name: 'Carteira Ethereum',
          type: 'Spot / tokens',
          valueUsd: walletValue,
          assets: validTokens.map((t) => ({
            symbol: t.symbol || t.name || 'TOKEN',
            amount: t.balance_formatted ?? t.balance ?? '0',
            valueUsd: num(t.usd_value)
          }))
        });
      } catch (err) {
        console.error(`[ETH] ${address}:`, err);
        errors.push(`${address.slice(0, 12)}…: ${axiosErrorMessage(err)}`);
      }
    })
  );

  const aggregatedProtocols = aggregateProtocols(allProtocols);
  const totalUsd = aggregatedProtocols.reduce((acc, p) => acc + p.valueUsd, 0);

  return {
    totalUsd,
    protocols: aggregatedProtocols,
    error: errors.length ? errors.join(' · ') : null
  };
};

function parseSolanaPortfolioBody(raw) {
  const data = raw && typeof raw === 'object' ? (raw.result ?? raw.data ?? raw) : null;
  if (!data || typeof data !== 'object') return { assets: [], totalUsd: 0 };

  const assets = [];
  let total = 0;

  const nb = data?.nativeBalance ?? data?.native_balance;
  if (nb) {
    const usd = num(nb.usd ?? nb.usdValue ?? nb.valueUsd ?? nb.usd_price);
    const lamports = nb.lamports;
    let solStr = nb.solana ?? nb.balance;
    if (solStr == null && lamports != null) {
      solStr = String(num(lamports) / 1e9);
    }
    if (usd > 0.005 || num(solStr) > 0) {
      assets.push({
        symbol: 'SOL',
        amount: formatAmountStr(solStr ?? 0),
        valueUsd: usd > 0 ? usd : 0
      });
      total += usd > 0 ? usd : 0;
    }
  }

  const tokenList = data?.tokens ?? data?.spl ?? data?.splTokens ?? [];
  for (const t of tokenList) {
    if (t.possibleSpam || t.possible_spam) continue;
    const usd = num(t.usdValue ?? t.usd_value ?? t.valueUsd ?? t.usd);
    const symbol = t.symbol || t.tokenSymbol || t.name || 'SPL';
    const amount = t.amount ?? t.balance ?? t.uiAmount ?? '0';
    if (usd <= 0 && num(amount) <= 0) continue;
    assets.push({
      symbol,
      amount: typeof amount === 'number' ? formatAmountStr(amount) : String(amount),
      valueUsd: usd
    });
    total += usd;
  }

  return { assets, totalUsd: total };
}

/** Carteira Solana: endpoint oficial gateway Moralis. */
export const fetchSolPortfolio = async (addresses) => {
  if (!addresses?.length) return { totalUsd: 0, protocols: [], error: null };
  assertMoralisKey();

  const allProtocols = [];
  const errors = [];

  await Promise.all(
    addresses.map(async (address) => {
      try {
        const { data } = await moralisSol.get(`/account/mainnet/${address}/portfolio`);

        const { assets, totalUsd } = parseSolanaPortfolioBody(data);

        if (assets.length === 0) return;

        allProtocols.push({
          name: 'Carteira Solana',
          type: 'Spot / SPL',
          valueUsd: totalUsd,
          assets
        });
      } catch (err) {
        console.error(`[SOL] ${address}:`, err);
        errors.push(`${address.slice(0, 8)}…: ${axiosErrorMessage(err)}`);
      }
    })
  );

  const aggregatedProtocols = aggregateProtocols(allProtocols);
  const totalUsd = aggregatedProtocols.reduce((acc, p) => acc + p.valueUsd, 0);

  return {
    totalUsd,
    protocols: aggregatedProtocols,
    error: errors.length ? errors.join(' · ') : null
  };
};
