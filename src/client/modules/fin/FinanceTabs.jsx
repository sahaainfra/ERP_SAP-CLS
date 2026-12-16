import Truncate from '../../platform/design/Truncate.jsx';

// Each tab set keeps its existing IDs so links, tests and panels agree.
export default function FinanceTabs({ tabs, tab, setTab, label, prefix, panelId = prefix + '-panel' }) {
  function move(event) {
    const keys = tabs.map(([key]) => key);
    const index = keys.indexOf(tab);
    const next = {
      ArrowRight: keys[(index + 1) % keys.length],
      ArrowLeft: keys[(index - 1 + keys.length) % keys.length],
      Home: keys[0],
      End: keys.at(-1),
    }[event.key];
    if (next == null) return;
    event.preventDefault();
    setTab(next);
    requestAnimationFrame(() => document.getElementById(prefix + '-' + next)?.focus());
  }
  return (
    <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>
      {tabs.map(([key, text, count]) => (
        <button key={key} id={prefix + '-' + key} type="button" role="tab" aria-selected={tab === key}
          aria-controls={panelId ?? undefined} tabIndex={tab === key ? 0 : -1}
          className={tab === key ? 'btn btn-primary' : 'btn'} onClick={() => setTab(key)}
          data-testid={prefix + '-' + key}>
          <Truncate text={text} />{count != null ? ' (' + count + ')' : ''}
        </button>
      ))}
    </div>
  );
}
