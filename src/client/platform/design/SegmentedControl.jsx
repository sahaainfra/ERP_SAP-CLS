import './SegmentedControl.css';

export default function SegmentedControl({ label, value, options, onChange }) {
  return (
    <div className="ui-segments" role="group" aria-label={label}>
      {options.map(({ key, label: text, icon: Icon }) => (
        <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>
          {Icon && <Icon size={16} aria-hidden="true" />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}
