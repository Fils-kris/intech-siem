import logoLight from '../../assets/logo-light.png'

export default function Logo({ size = 40, showText = true, className = '' }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div style={{
        background: '#fff',
        borderRadius: Math.round(size * 0.22),
        padding: Math.round(size * 0.08),
        display: 'inline-flex',
        flexShrink: 0,
        lineHeight: 0,
      }}>
        <img
          src={logoLight}
          alt="INTECH SIEM"
          style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
        />
      </div>
      {showText && (
        <div>
          <div className="font-black text-sm tracking-widest" style={{ color: 'var(--text-primary)', letterSpacing: '0.12em' }}>INTECH</div>
          <div className="font-mono text-xs tracking-widest" style={{ color: 'var(--cyan)', letterSpacing: '0.2em', fontSize: '10px', marginTop: '-2px' }}>— SIEM —</div>
        </div>
      )}
    </div>
  )
}
