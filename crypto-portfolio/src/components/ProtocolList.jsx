import { Layers } from 'lucide-react';

export default function ProtocolList({ title, protocols, chain }) {
  const formatUsd = (val) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  
  const titleClass = chain === 'solana' ? 'text-gradient-solana' : 'text-gradient-ethereum';

  if (!protocols || protocols.length === 0) return null;

  return (
    <div style={{ marginBottom: '32px' }}>
      <h3 className={titleClass} style={{ fontSize: '20px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Layers size={20} />
        {title} Positions
      </h3>

      <div style={{ display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
        {protocols.map((protocol, index) => (
          <div
            key={`${protocol.name}-${protocol.type}-${index}`}
            className="glass-panel animate-fade-in"
            style={{ padding: '20px', animationDelay: `${index * 0.1}s` }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <h4 style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 4px 0' }}>{protocol.name}</h4>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.1)', padding: '2px 8px', borderRadius: '12px' }}>
                  {protocol.type}
                </span>
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>
                {formatUsd(protocol.valueUsd)}
              </div>
            </div>
            
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '12px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Assets</div>
              {(protocol.assets || []).map((asset, i) => (
                <div
                  key={`${asset.symbol}-${i}`}
                  style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '4px' }}
                >
                  <span>
                    {asset.amount} {asset.symbol}
                  </span>
                  <span>{formatUsd(asset.valueUsd ?? 0)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
