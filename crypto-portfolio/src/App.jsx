import { useState, useCallback } from 'react';
import Dashboard from './components/Dashboard';
import ProtocolList from './components/ProtocolList';
import { fetchEthPortfolio, fetchSolPortfolio, assertMoralisKey } from './services/api';
import { isValidEthAddress, isValidSolAddress, sanitizeInput } from './utils/security';
import { Search, ShieldCheck, AlertCircle, KeyRound } from 'lucide-react';

function parseAddressList(raw) {
  return raw
    .split(/[\n,;\s]+/)
    .map((a) => sanitizeInput(a))
    .filter(Boolean);
}

function validateAddresses(ethList, solList) {
  const ethBad = ethList.filter((a) => !isValidEthAddress(a));
  const solBad = solList.filter((a) => !isValidSolAddress(a));
  const parts = [];
  if (ethBad.length) parts.push(`Ethereum inválido: ${ethBad.length} endereço(s)`);
  if (solBad.length) parts.push(`Solana inválido: ${solBad.length} endereço(s)`);
  return parts.length ? parts.join('. ') : null;
}

function App() {
  const [ethAddressesRaw, setEthAddressesRaw] = useState(
    () => localStorage.getItem('ethAddresses') || ''
  );
  const [solAddressesRaw, setSolAddressesRaw] = useState(
    () => localStorage.getItem('solAddresses') || ''
  );

  const [ethData, setEthData] = useState({ totalUsd: 0, protocols: [], error: null });
  const [solData, setSolData] = useState({ totalUsd: 0, protocols: [], error: null });
  const [isLoading, setIsLoading] = useState(false);
  const [banner, setBanner] = useState(null);

  const handleSearch = useCallback(
    async (e) => {
      if (e) e.preventDefault();

      setBanner(null);

      try {
        assertMoralisKey();
      } catch (err) {
        setBanner({ type: 'err', text: err.message });
        return;
      }

      const ethAddressList = parseAddressList(ethAddressesRaw);
      const solAddressList = parseAddressList(solAddressesRaw);

      if (ethAddressList.length === 0 && solAddressList.length === 0) {
        setBanner({ type: 'err', text: 'Informe pelo menos um endereço Ethereum ou Solana.' });
        setEthData({ totalUsd: 0, protocols: [], error: null });
        setSolData({ totalUsd: 0, protocols: [], error: null });
        return;
      }

      const invalidMsg = validateAddresses(ethAddressList, solAddressList);
      if (invalidMsg) {
        setBanner({ type: 'err', text: invalidMsg });
        return;
      }

      localStorage.setItem('ethAddresses', ethAddressesRaw);
      localStorage.setItem('solAddresses', solAddressesRaw);

      setIsLoading(true);

      try {
        const [ethResult, solResult] = await Promise.all([
          fetchEthPortfolio(ethAddressList),
          fetchSolPortfolio(solAddressList)
        ]);

        setEthData(ethResult);
        setSolData(solResult);

        const hints = [ethResult.error, solResult.error].filter(Boolean);
        if (hints.length) {
          setBanner({ type: 'warn', text: `Algumas carteiras falharam: ${hints.join(' | ')}` });
        }

        const empty =
          ethResult.protocols.length === 0 &&
          solResult.protocols.length === 0 &&
          !hints.length;
        if (empty) {
          setBanner({
            type: 'info',
            text: 'Nenhum saldo com valor em USD encontrado (ou carteiras vazias na API).'
          });
        }
      } catch (error) {
        console.error('Failed to fetch portfolios', error);
        setBanner({
          type: 'err',
          text: error.message || 'Falha ao consultar a Moralis.'
        });
      } finally {
        setIsLoading(false);
      }
    },
    [ethAddressesRaw, solAddressesRaw]
  );

  const showResults =
    isLoading || ethData.protocols.length > 0 || solData.protocols.length > 0 || banner;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-icon">
          <ShieldCheck size={32} className="text-gradient-solana shield-glow" />
        </div>
        <h1 className="app-title">DeFi Portfolio Tracker</h1>
        <p className="app-subtitle">
          Carteiras somente leitura (Ethereum + Solana). Dados agregados via Moralis — sem mocks.
        </p>
      </header>

      {!import.meta.env.VITE_MORALIS_API_KEY && (
        <div className="banner banner-err" style={{ marginBottom: '20px' }}>
          <KeyRound size={18} style={{ flexShrink: 0 }} />
          <span>
            <strong>Atenção:</strong> Chave da Moralis ausente. Crie o arquivo <code>.env.local</code> baseado no <code>.env.example</code> e insira sua <code>VITE_MORALIS_API_KEY</code>. Reinicie o servidor para aplicar.
          </span>
        </div>
      )}

      {banner && (
        <div
          className={`banner banner-${banner.type}`}
          role="status"
          style={{ marginBottom: '20px' }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{banner.text}</span>
        </div>
      )}

      <form onSubmit={handleSearch} className="glass-panel" style={{ marginBottom: '40px' }}>
        <div className="form-address-grid">
          <div>
            <label className="field-label">
              <span>Endereços Solana (várias carteiras)</span>
            </label>
            <textarea
              className="field-textarea"
              placeholder={'Um por linha, vírgula ou espaço\nEx.: HN7cABqL…'}
              value={solAddressesRaw}
              onChange={(e) => setSolAddressesRaw(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div>
            <label className="field-label">
              <span>Endereços Ethereum (várias carteiras)</span>
            </label>
            <textarea
              className="field-textarea"
              placeholder={'Um por linha\nEx.: 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'}
              value={ethAddressesRaw}
              onChange={(e) => setEthAddressesRaw(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={isLoading}>
            <Search size={16} />
            {isLoading ? 'Consultando…' : 'Analisar portfólio'}
          </button>
        </div>
      </form>

      {showResults && (
        <Dashboard
          totalEthUsd={ethData.totalUsd}
          totalSolUsd={solData.totalUsd}
          isLoading={isLoading}
        />
      )}

      {!isLoading && solData.protocols.length > 0 && (
        <ProtocolList title="Solana" chain="solana" protocols={solData.protocols} />
      )}

      {!isLoading && ethData.protocols.length > 0 && (
        <ProtocolList title="Ethereum" chain="ethereum" protocols={ethData.protocols} />
      )}
    </div>
  );
}

export default App;
