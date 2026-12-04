export function Segmented<T extends string>({ name, options, value, label, onChange }: { name: string; options: readonly T[]; value: T; label: (option: T) => string; onChange: (option: T) => void }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-full border border-rule-strong p-1">
      {options.map((option) => (
        <label
          key={option}
          className={`flex min-h-10 cursor-pointer items-center justify-center rounded-full px-3 text-center text-sm font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${
            value === option ? 'bg-white text-black' : 'text-mute hover:text-ink'
          }`}
        >
          <input type="radio" name={name} className="sr-only" checked={value === option} onChange={() => onChange(option)} />
          {label(option)}
        </label>
      ))}
    </div>
  )
}
