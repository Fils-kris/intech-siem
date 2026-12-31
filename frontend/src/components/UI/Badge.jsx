export default function Badge({ type, label, pulse = false }) {
  const map = {
    critique: 'badge-critique', elevee: 'badge-elevee', moyenne: 'badge-moyenne',
    faible: 'badge-faible', normale: 'badge-normal', nouvelle: 'badge-nouvelle',
    en_cours: 'badge-en_cours', resolue: 'badge-resolue', ignoree: 'badge-ignoree',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${map[type] || 'badge-faible'}`}>
      {pulse && <span className="w-1.5 h-1.5 rounded-full anim-blink" style={{ background: 'currentColor' }} />}
      {label}
    </span>
  )
}
