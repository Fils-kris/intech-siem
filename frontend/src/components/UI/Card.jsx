export default function Card({ children, className = '', style = {}, onClick }) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl ${className} ${onClick ? 'cursor-pointer' : ''}`}
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-dim)', ...style }}
    >
      {children}
    </div>
  )
}
