import { Wallet } from 'lucide-react';

export default function Dashboard({ totalEthUsd, totalSolUsd, isLoading }) {
  const totalUsd = totalEthUsd + totalSolUsd;

  const formatUsd = (val) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);

  const ethPercent = totalUsd > 0 ? ((totalEthUsd / totalUsd) * 100).toFixed(1) : '0';
  const solPercent = totalUsd > 0 ? ((totalSolUsd / totalUsd) * 100).toFixed(1) : '0';

  return (
    <div className="glass-panel animate-fade-in" style={{ marginBottom: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '16px', gap: '8px' }}>
        <Wallet size={24} className="text-gradient-solana" />
        <h2 style={{ fontSize: '18px', fontWeight: 600 }}>Valor total estimado (USD)</h2>
      </div>

      {isLoading ? (
        <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Carregando saldos…
        </div>
      ) : (
        <>
          <div style={{ marginBottom: '24px' }}>
            <h1 style={{ fontSize: '48px', fontWeight: 700, letterSpacing: '-1px' }}>
              {formatUsd(totalUsd)}
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '8px' }}>
              Preços conforme retorno da Moralis no momento da consulta.
            </p>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '14px',
                marginBottom: '8px',
                color: 'var(--text-secondary)'
              }}
            >
              <span>Alocação por rede</span>
            </div>
            <div
              style={{
                display: 'flex',
                height: '12px',
                borderRadius: '6px',
                overflow: 'hidden',
                background: 'rgba(0,0,0,0.3)'
              }}
            >
              <div
                style={{
                  width: `${solPercent}%`,
                  minWidth: totalSolUsd > 0 ? '4px' : 0,
                  background: 'var(--accent-solana-gradient)',
                  transition: 'width 0.5s ease'
                }}
              />
              <div
                style={{
                  width: `${ethPercent}%`,
                  minWidth: totalEthUsd > 0 ? '4px' : 0,
                  background: 'var(--accent-ethereum-gradient)',
                  transition: 'width 0.5s ease'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', fontSize: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  background: 'var(--accent-solana-gradient)'
                }}
              />
              <span style={{ color: 'var(--text-secondary)' }}>Solana ({solPercent}%)</span>
              <span style={{ fontWeight: 600 }}>{formatUsd(totalSolUsd)}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  background: 'var(--accent-ethereum-gradient)'
                }}
              />
              <span style={{ color: 'var(--text-secondary)' }}>Ethereum ({ethPercent}%)</span>
              <span style={{ fontWeight: 600 }}>{formatUsd(totalEthUsd)}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
